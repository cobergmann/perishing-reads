import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SORT,
  orderLibrary,
  parseSort,
  splitShelves,
  type LibraryRow,
} from "@/lib/library-view";
import { withParams } from "@/lib/search-params";

// Days apart, so nothing here turns on a millisecond.
function day(n: number): Date {
  return new Date(Date.UTC(2026, 8, n));
}

function item(
  id: string,
  row: Partial<LibraryRow> = {},
): LibraryRow & { id: string } {
  return {
    id,
    progress: 0,
    wordCount: 1000,
    createdAt: day(1),
    lastReadAt: null,
    ...row,
  };
}

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

// --- which shelf an item sits on -----------------------------------------

test("started and unfinished is what reading-now means", () => {
  const shelves = splitShelves([
    item("untouched", { progress: 0 }),
    item("started", { progress: 1 }),
    item("nearly", { progress: 99 }),
    item("done", { progress: 100 }),
  ]);

  assert.deepEqual(ids(shelves.reading), ["started", "nearly"]);
  assert.deepEqual(ids(shelves.ready), ["untouched"]);
  assert.deepEqual(ids(shelves.finished), ["done"]);
});

test("every item lands on exactly one shelf", () => {
  const items = [0, 1, 50, 99, 100].map((progress, i) =>
    item(`i${i}`, { progress }),
  );
  const shelves = splitShelves(items);

  assert.equal(
    shelves.reading.length + shelves.ready.length + shelves.finished.length,
    items.length,
  );
});

test("the order handed in is the order each shelf keeps", () => {
  const shelves = splitShelves([
    item("b", { progress: 40 }),
    item("a", { progress: 40 }),
  ]);
  assert.deepEqual(ids(shelves.reading), ["b", "a"]);
});

// --- ordering -------------------------------------------------------------

test("recently added is newest first", () => {
  const ordered = orderLibrary(
    [
      item("old", { createdAt: day(1) }),
      item("new", { createdAt: day(3) }),
      item("middle", { createdAt: day(2) }),
    ],
    "added",
  );
  assert.deepEqual(ids(ordered), ["new", "middle", "old"]);
});

test("recently read is most recently read first", () => {
  const ordered = orderLibrary(
    [
      item("last-week", { lastReadAt: day(1) }),
      item("today", { lastReadAt: day(9) }),
      item("yesterday", { lastReadAt: day(8) }),
    ],
    "read",
  );
  assert.deepEqual(ids(ordered), ["today", "yesterday", "last-week"]);
});

test("never read sorts after everything read, not before it", () => {
  // The failure this guards: a missing date read as zero, which would put
  // everything the reader has never opened above what they read this morning.
  const ordered = orderLibrary(
    [
      item("never", { lastReadAt: null, createdAt: day(5) }),
      item("read-once", { lastReadAt: day(2), createdAt: day(1) }),
    ],
    "read",
  );
  assert.deepEqual(ids(ordered), ["read-once", "never"]);
});

test("among items never read, recently read falls back to newest added", () => {
  const ordered = orderLibrary(
    [
      item("older", { createdAt: day(1) }),
      item("newer", { createdAt: day(4) }),
    ],
    "read",
  );
  assert.deepEqual(ids(ordered), ["newer", "older"]);
});

test("shortest first is fewest words first", () => {
  const ordered = orderLibrary(
    [
      item("long", { wordCount: 9000 }),
      item("short", { wordCount: 200 }),
      item("medium", { wordCount: 2000 }),
    ],
    "short",
  );
  assert.deepEqual(ids(ordered), ["short", "medium", "long"]);
});

test("an item with no countable text is last under shortest first", () => {
  // Zero words is a scanned PDF with no text layer — the absence of an
  // estimate rather than a one-second read, which is why it doesn't lead.
  const ordered = orderLibrary(
    [
      item("scanned", { wordCount: 0 }),
      item("brief", { wordCount: 300 }),
    ],
    "short",
  );
  assert.deepEqual(ids(ordered), ["brief", "scanned"]);
});

test("items of equal length come back newest added first", () => {
  const ordered = orderLibrary(
    [
      item("older", { wordCount: 500, createdAt: day(1) }),
      item("newer", { wordCount: 500, createdAt: day(2) }),
    ],
    "short",
  );
  assert.deepEqual(ids(ordered), ["newer", "older"]);
});

test("ordering leaves the caller's array alone", () => {
  const items = [item("a", { createdAt: day(1) }), item("b", { createdAt: day(2) })];
  orderLibrary(items, "added");
  assert.deepEqual(ids(items), ["a", "b"]);
});

// --- the sort in the address ---------------------------------------------

test("a sort nobody offers falls back to the default", () => {
  assert.equal(parseSort("short"), "short");
  assert.equal(parseSort(""), DEFAULT_SORT);
  assert.equal(parseSort("by-colour"), DEFAULT_SORT);
});

// --- changing one thing in the address -----------------------------------

test("changing the sort keeps the tags and the author", () => {
  const href = withParams(
    { tag: ["a", "b"], author: "Paul Graham" },
    { sort: "short" },
  );
  const query = new URLSearchParams(href.slice(href.indexOf("?") + 1));
  assert.deepEqual(query.getAll("tag"), ["a", "b"]);
  assert.equal(query.get("author"), "Paul Graham");
  assert.equal(query.get("sort"), "short");
});

test("a key set to null is dropped, which is what clearing a filter is", () => {
  assert.equal(withParams({ author: "X", sort: "short" }, { author: null }), "/?sort=short");
  assert.equal(withParams({ author: "X" }, { author: null }), "/");
});

test("an empty value is dropped rather than left dangling in the address", () => {
  assert.equal(withParams({ tag: "a" }, { author: "" }), "/?tag=a");
});

test("a key this code knows nothing about is carried across", () => {
  assert.ok(withParams({ somethingLater: "x" }, { sort: "added" }).includes("somethingLater=x"));
});

test("a path other than the library can be pointed at", () => {
  assert.equal(withParams({}, { tag: "a" }, "/highlights"), "/highlights?tag=a");
});
