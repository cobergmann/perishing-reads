// Opening a store that an earlier version of the app created.
//
// Every other test here starts from a database this build made, which is the
// one case a released app never faces: a reader's device already holds
// whatever the last deploy wrote. These open a store shaped by an older
// schema and then use it exactly as the app does.
import "fake-indexeddb/auto";

import { test } from "node:test";
import assert from "node:assert/strict";
import Dexie from "dexie";
import { localDbName } from "@/lib/local/db";
import { createHighlightLocally, updateProgressLocally } from "@/lib/local/mutations";
import { pendingCount } from "@/lib/local/outbox";
import { purgeAccount, readItem } from "@/lib/local/store";

const READER = "55555555-5555-4555-8555-555555555555";

/**
 * The schema as shipped in the downloads release: items, highlights and meta,
 * with no outbox and no sequence.
 */
async function seedVersion3(userId: string) {
  const db = new Dexie(localDbName(userId));
  db.version(1).stores({ items: "id", highlights: "id, itemId" });
  db.version(2).stores({ items: "id", highlights: "id, itemId", meta: "key" });
  db.version(3).stores({
    items: "id, downloadedAt",
    highlights: "id, itemId",
    meta: "key",
  });
  await db.open();

  await db.table("items").put({
    id: "a1",
    title: "Kept From Before",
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
    downloadedAt: Date.now(),
  });
  await db.table("highlights").put({
    id: "old-1",
    itemId: "a1",
    text: "quick",
    startOffset: 4,
    endOffset: 9,
    note: null,
    createdAt: 1,
  });

  db.close();
}

test("a store from the previous release still takes a highlight", async () => {
  // The production path: the reader downloaded an article on the last deploy,
  // and now highlights something on this one. Nothing about that is fresh.
  await seedVersion3(READER);

  const result = await createHighlightLocally(READER, "a1", {
    id: "new-1",
    itemId: "a1",
    text: "brown",
    startOffset: 10,
    endOffset: 15,
    note: null,
    createdAt: Date.now(),
  });

  assert.equal(result.outcome, "created");

  const stored = await readItem(READER, "a1");
  assert.deepEqual(
    stored?.highlights.map((h) => h.id).sort(),
    ["new-1", "old-1"],
    "the highlight made before the upgrade is still there, with the new one",
  );
  assert.equal(await pendingCount(READER), 1);

  await purgeAccount(READER);
});

test("a store from the previous release still takes progress", async () => {
  await seedVersion3(READER);

  await updateProgressLocally(READER, "a1", 10);

  assert.equal((await readItem(READER, "a1"))?.item.progress, 10);
  assert.equal(await pendingCount(READER), 1);

  await purgeAccount(READER);
});

test("what the previous release downloaded is still downloaded", async () => {
  // The upgrade must not quietly turn a kept article back into a cache.
  await seedVersion3(READER);

  const stored = await readItem(READER, "a1");
  assert.ok(stored?.item.downloadedAt, "still kept on this device");

  await purgeAccount(READER);
});
