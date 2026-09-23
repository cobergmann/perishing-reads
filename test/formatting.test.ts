import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { buildContent, extractParagraph, resolveBlockType } from "@/lib/formatting";

// The extractors are typed against a structural subset of the DOM so they can
// run on linkedom server-side; the casts here are that same subset.
function parse(html: string) {
  const { document } = parseHTML(`<div id="root">${html}</div>`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return document.getElementById("root") as any;
}

function firstChild(html: string) {
  return parse(html).childNodes[0];
}

test("a plain paragraph collapses whitespace the way textContent did", () => {
  const { text, spans } = extractParagraph(firstChild("<p>  a   b \n c  </p>"));
  assert.equal(text, "a b c");
  assert.deepEqual(spans, []);
});

test("bold, italic and links are recorded as offsets into the collapsed text", () => {
  const { text, spans } = extractParagraph(
    firstChild('<p>Plain <strong>bold</strong> and <em>italic</em> and <a href="/x">link</a>.</p>'),
  );
  assert.equal(text, "Plain bold and italic and link.");
  assert.deepEqual(spans, [
    { type: "bold", start: 6, end: 10 },
    { type: "italic", start: 15, end: 21 },
    { type: "link", start: 26, end: 30, href: "/x" },
  ]);
  // The offsets must address the text they claim to.
  assert.equal(text.slice(6, 10), "bold");
  assert.equal(text.slice(15, 21), "italic");
  assert.equal(text.slice(26, 30), "link");
});

test("a mark opening after deferred whitespace starts past the space", () => {
  const { text, spans } = extractParagraph(firstChild("<p>a   <b>b</b></p>"));
  assert.equal(text, "a b");
  assert.equal(text.slice(spans[0].start, spans[0].end), "b");
});

test("nested marks each get their own span", () => {
  const { text, spans } = extractParagraph(firstChild("<p><strong>a <em>b</em></strong></p>"));
  assert.equal(text, "a b");
  assert.deepEqual(
    [...spans].sort((x, y) => x.start - y.start || x.end - y.end),
    [
      { type: "italic", start: 2, end: 3 },
      { type: "bold", start: 0, end: 3 },
    ].sort((x, y) => x.start - y.start || x.end - y.end),
  );
});

test("an empty mark contributes no span", () => {
  const { spans } = extractParagraph(firstChild("<p>a<b></b>b</p>"));
  assert.deepEqual(spans, []);
});

test("an anchor with no href is not a link span", () => {
  const { text, spans } = extractParagraph(firstChild("<p><a>text</a></p>"));
  assert.equal(text, "text");
  assert.deepEqual(spans, []);
});

test("block types come from the tag, or from the nearest wrapping ancestor", () => {
  assert.equal(resolveBlockType(firstChild("<h1>x</h1>")), "heading1");
  assert.equal(resolveBlockType(firstChild("<h2>x</h2>")), "heading2");
  assert.equal(resolveBlockType(firstChild("<h4>x</h4>")), "heading3");
  assert.equal(resolveBlockType(firstChild("<p>x</p>")), null);
  // Editors that wrap a heading's text in a redundant inner element: the leaf
  // paragraph is the wrapper, so the type has to come from the ancestor.
  assert.equal(resolveBlockType(parse("<h2><p>x</p></h2>").querySelector("p")), "heading2");
  assert.equal(
    resolveBlockType(parse("<blockquote><p>x</p></blockquote>").querySelector("p")),
    "blockquote",
  );
});

test("buildContent joins blocks with a blank line and shifts spans to match", () => {
  const { content, formatting } = buildContent(
    parse("<h2>Title</h2><p>Some <strong>bold</strong> text.</p>"),
  );
  assert.equal(content, "Title\n\nSome bold text.");
  assert.deepEqual(formatting.blocks, [{ start: 0, type: "heading2" }]);
  assert.deepEqual(formatting.spans, [{ type: "bold", start: 12, end: 16 }]);
  assert.equal(content.slice(12, 16), "bold");
});

test("a container whose children are themselves blocks is not extracted twice", () => {
  const { content } = buildContent(parse("<blockquote><p>a</p><p>b</p></blockquote>"));
  assert.equal(content, "a\n\nb");
});

test("empty blocks are dropped entirely", () => {
  const { content } = buildContent(parse("<p>a</p><p>   </p><p>b</p>"));
  assert.equal(content, "a\n\nb");
});

test("a leading image is dropped as a hero, later ones are kept in place", () => {
  const { content } = buildContent(
    parse('<img src="/hero.png"><p>a</p><img src="/inline.png" alt="An [image]"><p>b</p>'),
    "https://example.com/post",
  );
  assert.equal(content, "a\n\n![An image](https://example.com/inline.png)\n\nb");
});

test("images are deduplicated and resolved against the base URL", () => {
  const { content } = buildContent(
    parse('<p>a</p><img src="pic.png"><img src="pic.png">'),
    "https://example.com/dir/post",
  );
  assert.equal(content, "a\n\n![](https://example.com/dir/pic.png)");
});

test("lazy-loading attributes and srcset stand in for a missing src", () => {
  const { content } = buildContent(
    parse('<p>a</p><img data-src="/one.png"><img srcset="/two.png 2x, /three.png 3x">'),
    "https://example.com",
  );
  assert.equal(
    content,
    "a\n\n![](https://example.com/one.png)\n\n![](https://example.com/two.png)",
  );
});

test("data: and unresolvable image sources are skipped", () => {
  const { content } = buildContent(parse('<p>a</p><img src="data:image/png;base64,AAAA">'));
  assert.equal(content, "a");
});

// --- Content left outside any block ---------------------------------------
//
// The block scan cannot see text that sits between blocks rather than inside
// one, so buildContent puts every loose run into a paragraph first. This is
// the backstop against losing text silently; the upstream cause that produced
// loose runs in practice is covered in units.test.ts.

test("a loose run between blocks becomes a paragraph instead of vanishing", () => {
  const { content, formatting } = buildContent(
    parse('<p>before</p><a href="/x">loose link</a> and loose text.<p>after</p>'),
  );
  assert.equal(content, "before\n\nloose link and loose text.\n\nafter");
  const link = formatting.spans.find((s) => s.type === "link");
  assert.equal(content.slice(link!.start, link!.end), "loose link");
  assert.equal(link!.href, "/x");
});

test("a loose run is never appended to the block before it", () => {
  // After a real block boundary the two do not run together, so merging them
  // would glue "one" to "two".
  const { content } = buildContent(parse("<p>one</p>two"));
  assert.equal(content, "one\n\ntwo");
});

test("a loose run before any block is kept too", () => {
  const { content } = buildContent(parse("loose lead-in.<p>after</p>"));
  assert.equal(content, "loose lead-in.\n\nafter");
});

test("text in a non-block wrapper is kept rather than dropped", () => {
  const { content } = buildContent(parse("<p>a</p><div>wrapped</div><p>b</p>"));
  assert.equal(content, "a\n\nwrapped\n\nb");
});

test("whitespace between blocks is not mistaken for loose content", () => {
  const { content } = buildContent(parse("<p>a</p>\n  \n<p>b</p>"));
  assert.equal(content, "a\n\nb");
});

test("a block nested inside an inline tag is still descended into", () => {
  const { content } = buildContent(parse("<a href='/x'><p>inner</p></a>"));
  assert.equal(content, "inner");
});

test("a loose run keeps its place in the order of the document", () => {
  const { content } = buildContent(
    parse('<p>a</p><img src="/i.png">loose<p>b</p>'),
    "https://example.com",
  );
  assert.equal(content, "a\n\n![](https://example.com/i.png)\n\nloose\n\nb");
});

test("no text under the root is dropped, wherever the source left it", () => {
  const { content } = buildContent(
    parse(
      '<p>one </p><a href="/x">two</a> three.<div>four</div>' +
        "<blockquote><p>five</p>six</blockquote>",
    ),
  );
  const words = (content.match(/[a-z]+/g) ?? []).join(" ");
  assert.equal(words, "one two three four five six");
});
