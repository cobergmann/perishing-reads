import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidSpan, resolveCreate } from "@/lib/highlight-write";
import { ReadingSampler, TICK_MS } from "@/lib/reading-sampler";

// What a write has to survive once the same one can arrive more than once:
// a reply that went missing today, a queue flushed after a spell offline
// later. Both look identical to the server, and neither may leave a second
// row behind.

const SPAN = { startOffset: 10, endOffset: 20 };

test("a span has to name a real, forward stretch of the text", () => {
  assert.equal(isValidSpan({ startOffset: 0, endOffset: 5 }, 5), true);
  // Ends past the text, starts before it, or does not move.
  assert.equal(isValidSpan({ startOffset: 0, endOffset: 6 }, 5), false);
  assert.equal(isValidSpan({ startOffset: -1, endOffset: 5 }, 5), false);
  assert.equal(isValidSpan({ startOffset: 3, endOffset: 3 }, 5), false);
  // Backwards, and non-integer — a client that has muddled its endpoints.
  assert.equal(isValidSpan({ startOffset: 4, endOffset: 2 }, 5), false);
  assert.equal(isValidSpan({ startOffset: 0.5, endOffset: 3 }, 5), false);
});

test("a highlight sent for the first time is created under its own id", () => {
  const r = resolveCreate({
    requestedId: "abc",
    span: SPAN,
    storedUnderSameId: null,
    spanHolderId: null,
  });
  assert.deepEqual(r, { outcome: "created", id: "abc" });
});

test("the same write arriving twice is a replay, not a second highlight", () => {
  // The defining case: a send whose reply was lost, retried under the id it
  // already carried. The row it made is found, and nothing else happens.
  const r = resolveCreate({
    requestedId: "abc",
    span: SPAN,
    storedUnderSameId: SPAN,
    spanHolderId: "abc",
  });
  assert.deepEqual(r, { outcome: "replayed", id: "abc" });
});

test("two devices highlighting one passage offline merge onto the first", () => {
  // Neither device could have known the other's id, so the span is what
  // matches. The caller is handed the highlight that is actually stored.
  const r = resolveCreate({
    requestedId: "from-phone",
    span: SPAN,
    storedUnderSameId: null,
    spanHolderId: "from-laptop",
  });
  assert.deepEqual(r, { outcome: "merged", id: "from-laptop" });
});

test("a merge is distinguishable from a replay, because Undo depends on it", () => {
  // Undo may only remove a highlight this gesture actually made. Were a
  // merge reported as a plain create, Undo would delete a highlight — and
  // any note on it — that was made earlier and on purpose.
  const merged = resolveCreate({
    requestedId: "new",
    span: SPAN,
    storedUnderSameId: null,
    spanHolderId: "older",
  });
  const created = resolveCreate({
    requestedId: "new",
    span: SPAN,
    storedUnderSameId: null,
    spanHolderId: null,
  });
  assert.notEqual(merged.outcome, created.outcome);
  assert.equal(merged.outcome === "merged" && merged.id, "older");
});

test("an id already covering different words is refused, not overwritten", () => {
  // v4 UUIDs do not collide, so this is a client reusing an id — a bug or a
  // tampered payload. Honouring it would let one request destroy another.
  const r = resolveCreate({
    requestedId: "abc",
    span: SPAN,
    storedUnderSameId: { startOffset: 40, endOffset: 50 },
    spanHolderId: null,
  });
  assert.deepEqual(r, { outcome: "id-conflict" });
});

// --- reading sessions -------------------------------------------------

/** Reads far enough, for long enough, to clear the sampler's thresholds. */
function readEnough(sampler: ReadingSampler, untilMs = 10 * 60_000) {
  for (let t = TICK_MS; t <= untilMs; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
}

function countingIds() {
  let n = 0;
  return () => `id-${++n}`;
}

test("a sitting handed back is retried under the id it already had", () => {
  // Before ids, a send whose reply was lost was put back and sent again as a
  // fresh sitting, filing the same reading twice and making the reader look
  // faster than they are. The carried id is what lets the server recognise
  // the second send as the same sitting.
  const sampler = new ReadingSampler(3000, 0, 0, countingIds());
  readEnough(sampler);

  const first = sampler.take(60)!;
  assert.equal(first.id, "id-1");
  first.putBack();

  readEnough(sampler, 20 * 60_000);
  const retry = sampler.take(60)!;
  assert.equal(retry.id, "id-1", "the retry must not look like a new sitting");
});

test("a retried sitting is never smaller than the send it replaces", () => {
  // Which is what makes replacing the stored row the right thing to do: the
  // later send always covers at least the ground the earlier one did.
  const sampler = new ReadingSampler(3000, 0, 0, countingIds());
  readEnough(sampler);

  const first = sampler.take(60)!;
  first.putBack();
  readEnough(sampler, 15 * 60_000);
  const retry = sampler.take(80)!;

  assert.equal(retry.id, first.id);
  assert.ok(retry.sample.activeMs >= first.sample.activeMs);
  assert.ok(retry.sample.fractionCovered >= first.sample.fractionCovered);
});

test("sittings that reached the server get ids of their own", () => {
  const sampler = new ReadingSampler(3000, 0, 0, countingIds());
  readEnough(sampler);
  assert.equal(sampler.take(40)!.id, "id-1");
  readEnough(sampler, 20 * 60_000);
  assert.equal(sampler.take(80)!.id, "id-2");
});

test("a put-back that lost its claim does not lend its id to another sitting", () => {
  // putBack() already no-ops once a later take() has covered the same
  // ground. The id has to follow that rule, or the next sitting would go out
  // under an id the server has already stored and be treated as a correction
  // to it.
  const sampler = new ReadingSampler(3000, 0, 0, countingIds());
  readEnough(sampler);
  const stale = sampler.take(40)!;

  readEnough(sampler, 20 * 60_000);
  sampler.take(80); // supersedes the one above
  stale.putBack(); // arrives late, claim already gone

  readEnough(sampler, 30 * 60_000);
  assert.equal(sampler.take(100)!.id, "id-3");
});

test("restarting an article does not send the reread under the old id", () => {
  // The progress that sitting measured has been un-counted, so reusing its
  // id would have the server treat the reread as a correction to reading
  // that no longer exists.
  const sampler = new ReadingSampler(3000, 0, 0, countingIds());
  readEnough(sampler);
  sampler.take(60)!.putBack();

  sampler.restart();

  readEnough(sampler, 20 * 60_000);
  assert.equal(sampler.take(60)!.id, "id-2");
});
