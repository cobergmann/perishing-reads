import { test } from "node:test";
import assert from "node:assert/strict";
import { validateUsername } from "@/lib/username";
import { highlightAnchorId, highlightHref } from "@/lib/highlight-anchor";
import { extractFromText } from "@/lib/ingestion";
import { clamp } from "@/lib/clamp";
import { stringParam } from "@/lib/search-params";
import { SOURCE_LABELS, SOURCE_OPTIONS, SOURCE_VALUES } from "@/lib/sources";
import { isOwnedPath, pdfObjectPath } from "@/lib/storage";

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

test("clamp holds a value inside its bounds", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
  // Both readers rely on this collapsing rather than inverting when a piece
  // has shrunk to nothing.
  assert.equal(clamp(5, 3, 3), 3);
});

test("a search param is the single string, or nothing", () => {
  assert.equal(stringParam({ q: "hello" }, "q"), "hello");
  assert.equal(stringParam({ q: ["a", "b"] }, "q"), "");
  assert.equal(stringParam({}, "q"), "");
  assert.equal(stringParam({ q: undefined }, "q"), "");
});

test("every source has a label, and the picker only overrides the one", () => {
  for (const value of SOURCE_VALUES) {
    assert.ok(SOURCE_LABELS[value], `${value} has no label`);
  }
  assert.equal(SOURCE_OPTIONS.length, SOURCE_VALUES.length);
  // Every source is offered, and the most common one leads.
  assert.deepEqual(
    [...SOURCE_OPTIONS.map((o) => o.value)].sort(),
    [...SOURCE_VALUES].sort(),
  );
  assert.equal(SOURCE_OPTIONS[0].value, "ARTICLE");
  assert.deepEqual(
    SOURCE_OPTIONS.find((o) => o.value === "ARTICLE"),
    { value: "ARTICLE", label: "Article / blog" },
  );
  assert.deepEqual(
    SOURCE_OPTIONS.find((o) => o.value === "BOOK"),
    { value: "BOOK", label: "Book" },
  );
});

test("an uploaded PDF is keyed under its owner, which is what the bucket policy checks", () => {
  const path = pdfObjectPath("user-1", "My Paper.pdf");
  assert.ok(path.startsWith("user-1/"), path);
  assert.ok(path.endsWith("-My-Paper.pdf"), path);
  assert.ok(isOwnedPath("user-1", path));
  assert.ok(!isOwnedPath("user-2", path));
});

test("a file name cannot climb out of its owner's folder", () => {
  // Separators are what a traversal needs, and the sanitiser folds them into
  // hyphens — leaving one flat segment under the owner's prefix, which is the
  // shape the storage policy is written against.
  const path = pdfObjectPath("user-1", "../../etc/passwd.pdf");
  assert.ok(isOwnedPath("user-1", path));
  assert.ok(!path.slice("user-1/".length).includes("/"), path);
  assert.ok(!isOwnedPath("user-2", path));
});

test("a name that sanitises away still produces a usable object path", () => {
  const path = pdfObjectPath("user-1", "🙂🙂.pdf");
  assert.ok(path.endsWith("-document.pdf"), path);
});

test("two uploads of the same name do not collide", () => {
  assert.notEqual(pdfObjectPath("u", "a.pdf"), pdfObjectPath("u", "a.pdf"));
});
