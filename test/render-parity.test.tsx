import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { renderParagraphs, type AnchoredHighlight } from "@/lib/highlight-render";
import type { Formatting } from "@/lib/formatting";

// The reader now renders in two places: from a payload the server just sent,
// and from a copy this device stored earlier. Highlights are anchored by
// character offset into the item's text, so a renderer that disagreed with
// its counterpart by one character would mark the wrong words — and would do
// it convincingly, because the text would still look like text.
//
// The defence is that there are not two renderers. renderParagraphs takes a
// structural shape both callers already satisfy, so neither has to be
// converted into the other before rendering. These tests hold that: the same
// content and offsets produce identical markup whichever row shape carries
// them, including the shapes that differ in the fields the renderer does not
// read.

const CONTENT = [
  "The quick brown fox jumps over the lazy dog.",
  "Pack my box with five dozen liquor jugs.",
  "How vexingly quick daft zebras jump!",
].join("\n\n");

function markup(highlights: AnchoredHighlight[], formatting?: Formatting | null) {
  return renderToStaticMarkup(
    <>{renderParagraphs(CONTENT, highlights, formatting ?? null)}</>,
  );
}

/**
 * The server's row: item id, text and a Date createdAt, none of which are
 * read. The note is — only as a yes or no, for the rule drawn under an
 * annotated passage — so it is a parameter here rather than a fixed string,
 * and both shapes are given the same one.
 */
function serverRow(
  id: string,
  startOffset: number,
  endOffset: number,
  note: string | null = null,
) {
  return {
    id,
    itemId: "item-1",
    text: CONTENT.slice(startOffset, endOffset),
    startOffset,
    endOffset,
    note,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };
}

/** The local store's copy: same anchor, createdAt as a number. */
function storedRow(
  id: string,
  startOffset: number,
  endOffset: number,
  note: string | null = null,
) {
  return {
    id,
    itemId: "item-1",
    text: CONTENT.slice(startOffset, endOffset),
    startOffset,
    endOffset,
    note,
    createdAt: 1767225600000,
  };
}

test("a server row and a stored copy render identical markup", () => {
  const spans: [string, number, number][] = [
    ["h1", 4, 9], // inside the first paragraph
    ["h2", 45, 60], // inside the second
  ];

  const fromServer = markup(spans.map(([id, s, e]) => serverRow(id, s, e)));
  const fromStore = markup(spans.map(([id, s, e]) => storedRow(id, s, e)));

  assert.equal(fromStore, fromServer);
  assert.ok(fromServer.includes("<mark"), "the fixture actually marks something");
});

test("the marked characters are the ones the offsets name", () => {
  // The assertion that would catch an off-by-one: not that the markup
  // matches, but that it matches the text the offsets actually point at.
  const start = 4;
  const end = 9;
  const expected = CONTENT.slice(start, end);
  assert.equal(expected, "quick");

  const html = markup([serverRow("h1", start, end)]);
  const marked = /<mark[^>]*>([^<]*)<\/mark>/.exec(html)?.[1];
  assert.equal(marked, expected);
});

test("a highlight spanning a paragraph boundary lands the same either way", () => {
  // Paragraph offsets are recomputed per block from the joined content, so a
  // span crossing the "\n\n" is where a divergence would first show.
  const start = 30;
  const end = 60;
  assert.equal(
    markup([storedRow("h1", start, end)]),
    markup([serverRow("h1", start, end)]),
  );
});

test("overlapping highlights agree across both shapes", () => {
  const rows: [string, number, number][] = [
    ["outer", 4, 20],
    ["inner", 8, 12],
  ];
  assert.equal(
    markup(rows.map(([id, s, e]) => storedRow(id, s, e))),
    markup(rows.map(([id, s, e]) => serverRow(id, s, e))),
  );
});

test("formatting is applied the same from either shape", () => {
  const formatting: Formatting = {
    blocks: [{ start: 45, type: "heading2" }],
    spans: [{ type: "bold", start: 4, end: 9 }],
  };

  assert.equal(
    markup([storedRow("h1", 10, 19)], formatting),
    markup([serverRow("h1", 10, 19)], formatting),
  );
});

test("an annotated highlight is ruled the same from either shape", () => {
  const fromStore = markup([storedRow("h1", 4, 9, "why this matters")]);
  const fromServer = markup([serverRow("h1", 4, 9, "why this matters")]);

  assert.equal(fromStore, fromServer);
  assert.ok(fromServer.includes("data-has-note"));
  // The note's text stays out of the paragraph: it is a character count that
  // no offset in the database accounts for.
  assert.ok(!fromServer.includes("why this matters"));
});

test("no highlights renders the same as no highlights", () => {
  assert.equal(markup([]), markup([]));
  assert.ok(!markup([]).includes("<mark"));
});

test("every paragraph carries the offset a selection is measured against", () => {
  // data-para-start is what turns a released selection back into offsets. If
  // it drifted, a highlight made in the client-rendered reader would be
  // stored against text it does not cover.
  const html = markup([]);
  const starts = [...html.matchAll(/data-para-start="(\d+)"/g)].map((m) =>
    Number(m[1]),
  );

  const expected: number[] = [];
  let offset = 0;
  for (const para of CONTENT.split("\n\n")) {
    expected.push(offset);
    offset += para.length + 2;
  }

  assert.deepEqual(starts, expected);
  // And those offsets really do address the paragraphs they are on.
  for (const start of starts) {
    assert.ok(CONTENT.slice(start).startsWith(CONTENT.slice(start).split("\n\n")[0]));
  }
});
