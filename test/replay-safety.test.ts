import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidSpan, resolveCreate } from "@/lib/highlight-write";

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
