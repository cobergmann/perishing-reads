import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { Highlight } from "@prisma/client";
import type { Formatting } from "@/lib/formatting";
import { renderParagraphs } from "@/lib/highlight-render";

function highlight(
  id: string,
  startOffset: number,
  endOffset: number,
  note: string | null = null,
): Highlight {
  return {
    id,
    itemId: "item",
    text: "",
    startOffset,
    endOffset,
    note,
    createdAt: new Date(0),
  };
}

function render(
  content: string,
  highlights: Highlight[] = [],
  formatting: Formatting | null = null,
) {
  return renderToStaticMarkup(<>{renderParagraphs(content, highlights, formatting)}</>);
}

test("a paragraph carries its own start offset, which selections are read against", () => {
  assert.equal(
    render("One.\n\nTwo."),
    '<p data-para-start="0" class="mb-5 font-reading text-lg leading-relaxed"><span>One.</span></p>' +
      '<p data-para-start="6" class="mb-5 font-reading text-lg leading-relaxed"><span>Two.</span></p>',
  );
});

test("blank paragraphs are dropped without disturbing later offsets", () => {
  const html = render("One.\n\n\n\nTwo.");
  assert.ok(html.includes('data-para-start="0"'));
  assert.ok(html.includes('data-para-start="8"'));
});

test("a highlight becomes a mark carrying its id and its anchor", () => {
  assert.equal(
    render("Hello there world.", [highlight("h1", 6, 11)]),
    '<p data-para-start="0" class="mb-5 font-reading text-lg leading-relaxed">' +
      "<span>Hello </span>" +
      '<mark id="highlight-h1" class="highlight" data-highlight-id="h1" data-highlight-ids="h1">there</mark>' +
      "<span> world.</span></p>",
  );
});

test("a highlight spanning paragraphs marks each one, anchoring only the first", () => {
  const html = render("First one.\n\nSecond one.", [highlight("h1", 6, 18)]);
  const marks = html.match(/<mark[^>]*>/g) ?? [];
  assert.equal(marks.length, 2);
  assert.equal(marks.filter((m) => m.includes('id="highlight-h1"')).length, 1);
  assert.ok(marks[0].includes('id="highlight-h1"'));
});

test("overlapping highlights each stay addressable rather than one swallowing the other", () => {
  // The same words highlighted twice, and a phrase inside a highlighted
  // sentence: every row in the database has to be reachable, or deleting the
  // one that was drawn would make a swallowed one reappear on the next load.
  const html = render("abcdefghij", [highlight("outer", 0, 10), highlight("inner", 3, 6)]);
  const marks = html.match(/<mark[^>]*>/g) ?? [];
  assert.equal(marks.length, 3);
  // The narrowest highlight covering a run is what a tap acts on.
  assert.ok(marks[1].includes('data-highlight-id="inner"'));
  assert.ok(marks[1].includes('data-highlight-ids="inner outer"'));
  // Both ids anchor exactly once, on the first run that carries them.
  assert.equal((html.match(/id="highlight-outer"/g) ?? []).length, 1);
  assert.equal((html.match(/id="highlight-inner"/g) ?? []).length, 1);
});

test("a note on a highlight is announced on every mark it splits into", () => {
  // The rule under an annotated passage is the only thing on the page saying
  // there is a note to open, so a highlight that wraps or crosses a
  // formatting boundary has to carry it on each piece, not just the first.
  const formatting: Formatting = { spans: [{ type: "bold", start: 4, end: 8 }], blocks: [] };
  const html = render("aaaabbbbcccc", [highlight("h1", 2, 10, "worth returning to")], formatting);
  const marks = html.match(/<mark[^>]*>/g) ?? [];
  assert.equal(marks.length, 3);
  assert.ok(marks.every((m) => m.includes("data-has-note")));
  // Only its presence travels — the note itself is read in the popover, and
  // putting it in the paragraph would shift every offset after it.
  assert.ok(!html.includes("worth returning to"));
});

test("a highlight without a note says nothing", () => {
  const html = render("abcdef", [highlight("h1", 0, 6)]);
  assert.ok(!html.includes("data-has-note"));
});

test("a plain highlight nested in an annotated one is not ruled", () => {
  // A tap on the shared run opens the inner highlight, which has no note, so
  // ruling it would promise one that never appears.
  const html = render("abcdefghij", [
    highlight("outer", 0, 10, "a note"),
    highlight("inner", 3, 6),
  ]);
  const marks = html.match(/<mark[^>]*>/g) ?? [];
  assert.equal(marks.length, 3);
  assert.ok(marks[0].includes("data-has-note"));
  assert.ok(!marks[1].includes("data-has-note"));
  assert.ok(marks[2].includes("data-has-note"));
});

test("a highlight is clamped to the paragraph it overlaps", () => {
  const html = render("abc", [highlight("h1", -5, 99)]);
  assert.ok(html.includes(">abc</mark>"));
});

test("a zero-length highlight draws nothing", () => {
  const html = render("abc", [highlight("h1", 1, 1)]);
  assert.ok(!html.includes("<mark"));
});

test("formatting spans render as nested inline elements", () => {
  const formatting: Formatting = {
    spans: [
      { type: "bold", start: 0, end: 4 },
      { type: "italic", start: 5, end: 9 },
      { type: "link", start: 10, end: 14, href: "https://example.com" },
    ],
    blocks: [],
  };
  const html = render("bold ital link", [], formatting);
  assert.ok(html.includes("<strong>bold</strong>"));
  assert.ok(html.includes("<em>ital</em>"));
  assert.ok(
    html.includes(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer" class="underline underline-offset-2">link</a>',
    ),
  );
});

test("a highlight crossing a formatting boundary splits into marks that share one anchor", () => {
  const formatting: Formatting = { spans: [{ type: "bold", start: 4, end: 8 }], blocks: [] };
  const html = render("aaaabbbbcccc", [highlight("h1", 2, 10)], formatting);
  const marks = html.match(/<mark[^>]*>/g) ?? [];
  assert.equal(marks.length, 3);
  assert.equal((html.match(/id="highlight-h1"/g) ?? []).length, 1);
  assert.ok(html.includes("<strong>bbbb</strong>"));
});

test("headings render at their mapped tag and keep their paragraph offset", () => {
  const formatting: Formatting = {
    spans: [],
    blocks: [
      { start: 0, type: "heading1" },
      { start: 4, type: "heading2" },
      { start: 8, type: "heading3" },
    ],
  };
  const html = render("h1\n\nh2\n\nh3", [], formatting);
  assert.ok(html.includes('<h2 data-para-start="0" class="mt-8 mb-4 font-reading text-xl font-medium">'));
  assert.ok(html.includes('<h3 data-para-start="4" class="mt-6 mb-3 font-reading text-lg font-medium">'));
  assert.ok(html.includes('<h4 data-para-start="8" class="mt-6 mb-3 font-reading text-base font-medium">'));
});

test("consecutive blockquote paragraphs are grouped under one blockquote", () => {
  const formatting: Formatting = {
    spans: [],
    blocks: [
      { start: 0, type: "blockquote" },
      { start: 5, type: "blockquote" },
    ],
  };
  const html = render("one.\n\ntwo.\n\nplain", [], formatting);
  assert.equal((html.match(/<blockquote/g) ?? []).length, 1);
  assert.ok(
    html.startsWith('<blockquote class="mb-5 border-l-2 border-border-strong pl-4">'),
  );
  assert.ok(html.endsWith('<p data-para-start="12" class="mb-5 font-reading text-lg leading-relaxed"><span>plain</span></p>'));
});

test("non-adjacent blockquotes are not merged", () => {
  const formatting: Formatting = {
    spans: [],
    blocks: [
      { start: 0, type: "blockquote" },
      { start: 16, type: "blockquote" },
    ],
  };
  const html = render("quote.\n\nplain.\n\nquote.", [], formatting);
  assert.equal((html.match(/<blockquote/g) ?? []).length, 2);
});

test("an image paragraph renders as the expandable thumbnail, not as text", () => {
  const html = render("text\n\n![Some alt](https://example.com/pic.png)");
  assert.ok(html.includes('src="https://example.com/pic.png"'));
  assert.ok(html.includes('aria-label="Expand image: Some alt"'));
  // Images sit outside the highlightable paragraphs.
  assert.ok(!html.includes('data-para-start="6"'));
});

test("a bracketed URL that is not an image is left as ordinary text", () => {
  const html = render("![oops](");
  assert.ok(html.includes("<p"));
  assert.ok(!html.includes("<img"));
});
