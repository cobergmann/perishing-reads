import { test } from "node:test";
import assert from "node:assert/strict";
import { validateUsername } from "@/lib/username";
import { highlightAnchorId, highlightHref } from "@/lib/highlight-anchor";
import { extractFromText } from "@/lib/ingestion";

test("usernames must start with a letter and be 3-20 word characters", () => {
  assert.equal(validateUsername("abc"), null);
  assert.equal(validateUsername("a_1"), null);
  assert.equal(validateUsername("a".repeat(20)), null);
  for (const bad of ["ab", "1abc", "_abc", "a".repeat(21), "has space", "has-dash", ""]) {
    assert.ok(validateUsername(bad), `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test("a highlight's anchor and href stay in step with each other", () => {
  assert.equal(highlightAnchorId("abc"), "highlight-abc");
  assert.equal(highlightHref("item1", "abc"), "/items/item1#highlight-abc");
});

test("pasted text with blank lines is split on them", () => {
  const result = extractFromText("One.\n\n\nTwo.\nStill two.", "T");
  assert.equal(result.content, "One.\n\nTwo.\nStill two.");
  assert.equal(result.title, "T");
  assert.equal(result.byline, null);
});

test("pasted text with no blank line is split per line instead", () => {
  assert.equal(extractFromText("One.\nTwo.", "T").content, "One.\n\nTwo.");
});

test("pasted text normalises CRLF and drops empty lines", () => {
  assert.equal(extractFromText("One.\r\n\r\n  \r\n\r\nTwo.", "T").content, "One.\n\nTwo.");
});

test("empty pasted text is rejected", () => {
  assert.throws(() => extractFromText("   \n  ", "T"), /empty/i);
});
