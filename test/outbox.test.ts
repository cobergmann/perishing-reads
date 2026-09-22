// The queue of writes made without a network, and what happens to them.
import "fake-indexeddb/auto";

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dedupeKeyFor,
  enqueue,
  MAX_ATTEMPTS,
  pending,
  pendingCount,
  recordFailure,
  settle,
  type PendingWrite,
} from "@/lib/local/outbox";
import {
  createHighlightLocally,
  deleteHighlightLocally,
  updateNoteLocally,
  updateProgressLocally,
} from "@/lib/local/mutations";
import { onOutboxChange } from "@/lib/local/outbox-events";
import { purgeAccount, readItem, saveItem } from "@/lib/local/store";

const READER = "33333333-3333-4333-8333-333333333333";

function article(id = "a1") {
  return {
    id,
    title: "An Article",
    authors: ["A Writer"],
    source: "ARTICLE",
    sourceUrl: null,
    content: "the quick brown fox jumps over the lazy dog",
    formatting: null,
    progress: 0,
    wordCount: 9,
    pageCount: null,
    storagePath: null,
    syncedAt: 1,
    downloadedAt: null,
  };
}

function mark(id: string, start: number, end: number, itemId = "a1") {
  return {
    id,
    itemId,
    text: "brown",
    startOffset: start,
    endOffset: end,
    note: null,
    createdAt: 1,
  };
}

test("what accumulates and what supersedes is decided per kind", () => {
  const progress: PendingWrite = { kind: "item.progress", itemId: "a1", progress: 40 };
  const note: PendingWrite = {
    kind: "highlight.note",
    itemId: "a1",
    highlightId: "h1",
    note: "x",
  };
  const created: PendingWrite = {
    kind: "highlight.create",
    itemId: "a1",
    highlight: mark("h1", 4, 9),
  };

  // Statements of what something is now: only the last one matters.
  assert.equal(dedupeKeyFor(progress), "item.progress:a1");
  assert.equal(dedupeKeyFor(note), "highlight.note:h1");
  // Things that happened: collapsing them would lose them.
  assert.equal(dedupeKeyFor(created), undefined);
});

test("scrolling offline leaves one progress write, not hundreds", async () => {
  for (let percent = 1; percent <= 50; percent++) {
    await enqueue(READER, { kind: "item.progress", itemId: "a1", progress: percent });
  }

  const queued = await pending(READER);
  assert.equal(queued.length, 1);
  assert.deepEqual((queued[0].payload as { progress: number }).progress, 50);

  await purgeAccount(READER);
});

test("progress on different articles does not collapse together", async () => {
  await enqueue(READER, { kind: "item.progress", itemId: "a1", progress: 10 });
  await enqueue(READER, { kind: "item.progress", itemId: "a2", progress: 20 });

  assert.equal(await pendingCount(READER), 2);
  await purgeAccount(READER);
});

test("a superseding write keeps its place in the queue", async () => {
  // The reader set progress, then highlighted something. Replacing the
  // progress write must not move it behind the highlight it preceded.
  await enqueue(READER, { kind: "item.progress", itemId: "a1", progress: 10 }, 100);
  await enqueue(
    READER,
    { kind: "highlight.create", itemId: "a1", highlight: mark("h1", 4, 9) },
    200,
  );
  await enqueue(READER, { kind: "item.progress", itemId: "a1", progress: 30 }, 300);

  const queued = await pending(READER);
  assert.deepEqual(queued.map((e) => e.kind), ["item.progress", "highlight.create"]);
  assert.equal((queued[0].payload as { progress: number }).progress, 30);

  await purgeAccount(READER);
});

test("highlights accumulate — one is not a correction to the one before", async () => {
  await enqueue(READER, {
    kind: "highlight.create",
    itemId: "a1",
    highlight: mark("h1", 4, 9),
  });
  await enqueue(READER, {
    kind: "highlight.create",
    itemId: "a1",
    highlight: mark("h2", 20, 25),
  });

  assert.equal(await pendingCount(READER), 2);
  await purgeAccount(READER);
});

test("writes made in the same millisecond keep the order they were made in", async () => {
  // The bug this pins: ordering by a clock puts these two equal, and a
  // tiebreak on their random ids then decides between them at random. Half
  // the time the delete goes first, the create lands after it, and the
  // highlight the reader removed is the one left behind on the server.
  const sameMoment = 1_000;
  await enqueue(
    READER,
    { kind: "highlight.create", itemId: "a1", highlight: mark("h1", 4, 9) },
    sameMoment,
  );
  await enqueue(
    READER,
    { kind: "highlight.delete", itemId: "a1", highlightId: "h1" },
    sameMoment,
  );

  assert.deepEqual(
    (await pending(READER)).map((e) => e.kind),
    ["highlight.create", "highlight.delete"],
  );

  await purgeAccount(READER);
});

test("a write the server accepted stops being owed", async () => {
  const entry = await enqueue(READER, {
    kind: "highlight.delete",
    itemId: "a1",
    highlightId: "h1",
  });
  await settle(READER, entry.id);
  assert.equal(await pendingCount(READER), 0);
  await purgeAccount(READER);
});

test("a write is retried several times before it is given up on", async () => {
  // "The server said no" and "something went wrong on the way there" are not
  // reliably distinguishable from here, and dropping a reader's highlight on
  // that ambiguity is the worse mistake — so it takes more than one refusal.
  const entry = await enqueue(READER, {
    kind: "highlight.create",
    itemId: "a1",
    highlight: mark("h1", 4, 9),
  });

  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
    const { givenUp } = await recordFailure(READER, entry.id);
    assert.equal(givenUp, false, `attempt ${attempt} must not give up`);
    assert.equal(await pendingCount(READER), 1);
  }

  const last = await recordFailure(READER, entry.id);
  assert.equal(last.givenUp, true);
  assert.equal(await pendingCount(READER), 0);

  await purgeAccount(READER);
});

// --- what the reader sees while it is queued -------------------------

test("a highlight made offline is in the article immediately", async () => {
  // The whole point: the reader must not have to wait for a network to see
  // what they just did.
  await saveItem(READER, article(), []);

  const result = await createHighlightLocally(READER, "a1", mark("h1", 4, 9));
  assert.equal(result.outcome, "created");

  const stored = await readItem(READER, "a1");
  assert.deepEqual(stored?.highlights.map((h) => h.id), ["h1"]);
  assert.equal(await pendingCount(READER), 1);

  await purgeAccount(READER);
});

test("offline, the same passage twice is still one highlight", async () => {
  // Answered from the local rows through the same table the Server Action
  // uses, so a reader offline is told what a reader online would be told.
  await saveItem(READER, article(), []);
  await createHighlightLocally(READER, "a1", mark("h1", 4, 9));

  const again = await createHighlightLocally(READER, "a1", mark("h2", 4, 9));
  assert.equal(again.outcome, "merged");
  assert.equal(again.outcome === "merged" && again.id, "h1");

  const stored = await readItem(READER, "a1");
  assert.equal(stored?.highlights.length, 1);
  assert.equal(await pendingCount(READER), 1, "the merge queued nothing new");

  await purgeAccount(READER);
});

test("undoing offline removes it here and queues the removal", async () => {
  await saveItem(READER, article(), []);
  await createHighlightLocally(READER, "a1", mark("h1", 4, 9));
  await deleteHighlightLocally(READER, "a1", "h1");

  assert.deepEqual((await readItem(READER, "a1"))?.highlights, []);
  assert.deepEqual(
    (await pending(READER)).map((e) => e.kind),
    ["highlight.create", "highlight.delete"],
    "in the order they happened — the delete cannot arrive first",
  );

  await purgeAccount(READER);
});

test("a note written offline shows on the highlight", async () => {
  await saveItem(READER, article(), []);
  await createHighlightLocally(READER, "a1", mark("h1", 4, 9));
  await updateNoteLocally(READER, "a1", "h1", "worth remembering");

  const stored = await readItem(READER, "a1");
  assert.equal(stored?.highlights[0].note, "worth remembering");

  await purgeAccount(READER);
});

test("progress moved offline is what the article shows", async () => {
  await saveItem(READER, article(), []);
  await updateProgressLocally(READER, "a1", 42);

  assert.equal((await readItem(READER, "a1"))?.item.progress, 42);

  await purgeAccount(READER);
});

test("one reader's queue is not another's", async () => {
  const other = "44444444-4444-4444-8444-444444444444";
  await enqueue(READER, { kind: "item.progress", itemId: "a1", progress: 10 });

  assert.equal(await pendingCount(other), 0);

  await purgeAccount(READER);
  await purgeAccount(other);
});

test("a queued write is announced once it can be read back", async () => {
  // The announcement is what gets an ordinary write sent now rather than on
  // the next thirty-second tick, and whoever hears it drains the queue by
  // reading it. Announcing from inside the transaction would have that read
  // happen against a write not yet committed — so this asserts the order,
  // not merely that something fired.
  const stand_in = new EventTarget();
  (globalThis as { window?: EventTarget }).window = stand_in;

  let readBack: Promise<number> | null = null;
  const stopListening = onOutboxChange(() => {
    readBack = pendingCount(READER);
  });

  try {
    await enqueue(READER, { kind: "item.progress", itemId: "a1", progress: 10 });
    assert.notEqual(readBack, null, "queueing a write announced nothing");
    assert.equal(await readBack, 1);
  } finally {
    stopListening();
    delete (globalThis as { window?: EventTarget }).window;
    await purgeAccount(READER);
  }
});
