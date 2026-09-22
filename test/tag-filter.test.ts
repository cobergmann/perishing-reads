import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleTagHref, TAG_PARAM } from "@/lib/tag-filter";
import { stringArrayParam } from "@/lib/search-params";

// --- reading a key that may repeat ---------------------------------------

test("one value and several read the same way", () => {
  assert.deepEqual(stringArrayParam({ tag: "a" }, "tag"), ["a"]);
  assert.deepEqual(stringArrayParam({ tag: ["a", "b"] }, "tag"), ["a", "b"]);
  assert.deepEqual(stringArrayParam({}, "tag"), []);
});

test("a key with nothing behind it is not a filter", () => {
  assert.deepEqual(stringArrayParam({ tag: "" }, "tag"), []);
  assert.deepEqual(stringArrayParam({ tag: ["a", ""] }, "tag"), ["a"]);
});

test("the same tag twice in an address counts once", () => {
  assert.deepEqual(stringArrayParam({ tag: ["a", "a"] }, "tag"), ["a"]);
});

// --- switching a tag on and off ------------------------------------------

test("a tag goes on, and off again", () => {
  const on = toggleTagHref({}, "a");
  assert.equal(on, `/?${TAG_PARAM}=a`);
  assert.equal(toggleTagHref({ tag: "a" }, "a"), "/");
});

test("tags accumulate rather than replacing each other", () => {
  assert.equal(toggleTagHref({ tag: "a" }, "b"), "/?tag=a&tag=b");
  assert.equal(toggleTagHref({ tag: ["a", "b"] }, "c"), "/?tag=a&tag=b&tag=c");
});

test("switching one off leaves the others alone", () => {
  assert.equal(toggleTagHref({ tag: ["a", "b", "c"] }, "b"), "/?tag=a&tag=c");
});

test("the other filters survive a tag being switched", () => {
  // The failure this guards: narrowing by tag silently throwing away the
  // sort or the author already picked.
  const href = toggleTagHref({ sort: "short", author: "Paul Graham" }, "a");
  const query = new URLSearchParams(href.slice(href.indexOf("?") + 1));
  assert.equal(query.get("sort"), "short");
  assert.equal(query.get("author"), "Paul Graham");
  assert.deepEqual(query.getAll("tag"), ["a"]);
});

test("a filter key this code knows nothing about is still carried across", () => {
  const href = toggleTagHref({ somethingLater: "x" }, "a");
  assert.ok(href.includes("somethingLater=x"));
});

test("an empty filter is dropped rather than left dangling in the address", () => {
  assert.equal(toggleTagHref({ sort: "", author: "" }, "a"), "/?tag=a");
});

test("names needing escaping survive the round trip", () => {
  const href = toggleTagHref({ author: "Paul Graham" }, "opp b & c");
  const query = new URLSearchParams(href.slice(href.indexOf("?") + 1));
  assert.equal(query.get("author"), "Paul Graham");
  assert.deepEqual(query.getAll("tag"), ["opp b & c"]);
});

test("clearing the last tag gives a bare path, not a trailing question mark", () => {
  assert.equal(toggleTagHref({ tag: "a" }, "a"), "/");
});
