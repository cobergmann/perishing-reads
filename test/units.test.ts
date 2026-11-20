import { test } from "node:test";
import assert from "node:assert/strict";
import { validateUsername } from "@/lib/username";
import { highlightAnchorId, highlightHref } from "@/lib/highlight-anchor";
import {
  extractFromText,
  extractReadableArticle,
  extractXArticle,
} from "@/lib/ingestion";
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

test("every source has a label, and the picker offers all of them", () => {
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
  // The picker's label is the list's label. It used to differ for ARTICLE,
  // which was offered as "Article / blog"; the two kinds it was naming are
  // the same kind, so there is nothing left for the picker to override.
  for (const option of SOURCE_OPTIONS) {
    assert.equal(option.label, SOURCE_LABELS[option.value]);
  }
});

test("the categories are about the form of a document, not its publisher", () => {
  // Substack, X and Book were values here and are gone: the first two named
  // platforms rather than kinds of reading, and nothing in the app had a use
  // for the third. A stale reference to any of them is a bug that typechecks
  // nowhere else, since the enum is generated.
  assert.deepEqual(
    [...SOURCE_VALUES].sort(),
    ["ARTICLE", "ESSAY", "OTHER", "PDF", "TRANSCRIPT"],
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

// --- Pages written in legacy inline markup ---------------------------------
//
// Readability assembles <br><br>-separated prose into paragraphs, but stops at
// the first child it does not count as phrasing content, and its phrasing list
// omits <u>, <font> and the other legacy presentational tags. A page that
// wraps its link text in one of those — the house style of a whole generation
// of hand-written pages — therefore had each such paragraph cut off at its
// first link, losing the link and the rest of the sentence.

// Enough prose either side to clear Readability's character threshold, in the
// same shape those pages use: one <font> block, paragraphs split by <br><br>,
// link text wrapped in <u>.
function legacyPage(body: string): string {
  const filler =
    "The argument here is set out at some length so that the extractor has " +
    "a genuine article to work with rather than a fragment, because a short " +
    "page is discarded before any of the paragraph assembly under test runs.";
  return `<html><body><table><tr><td><font size="2">
    ${filler}<br /><br />${body}<br /><br />${filler}
  </font></td></tr></table></body></html>`;
}

test("a sentence is not cut off at a link wrapped in legacy markup", async () => {
  const { content } = await extractReadableArticle(
    legacyPage('Autonomy means not being <a href="x.html"><u>slowed down</u></a> by anyone.'),
    "https://example.com/a.html",
  );
  assert.match(content, /Autonomy means not being slowed down by anyone\./);
});

test("the link inside legacy markup survives as a link span", async () => {
  const { content, formatting } = await extractReadableArticle(
    legacyPage('Autonomy means not being <a href="x.html"><u>slowed down</u></a> by anyone.'),
    "https://example.com/a.html",
  );
  const link = formatting!.spans.find((s) => s.type === "link");
  assert.equal(content.slice(link!.start, link!.end), "slowed down");
  assert.equal(link!.href, "x.html");
});

test("a footnote marker wrapped in <font> does not truncate its paragraph", async () => {
  const { content } = await extractReadableArticle(
    legacyPage('That is the whole of it. <a href="#f1n"><font color="#dddddd">[1]</font></a>'),
    "https://example.com/a.html",
  );
  assert.match(content, /That is the whole of it\. \[1\]/);
});

test("every link on a legacy page keeps its paragraph intact", async () => {
  const { content } = await extractReadableArticle(
    legacyPage(
      'One <a href="a.html"><u>first</u></a> and done.<br /><br />' +
        'Two <a href="b.html"><u>second</u></a> and done.<br /><br />' +
        'Three <a href="c.html"><u>third</u></a> and done.',
    ),
    "https://example.com/a.html",
  );
  for (const [n, word] of [["One", "first"], ["Two", "second"], ["Three", "third"]]) {
    assert.match(content, new RegExp(`${n} ${word} and done\\.`));
  }
});

// X's own markup, reduced to the parts the extractor depends on: the
// schema.org wrapper it identifies an Article by, the headline and author it
// takes the title and byline from, the length it checks itself against, and
// the sign-in panel and reply column it has to leave behind. The attribute
// spelling is X's: React renders `itemProp`, not `itemprop`, and linkedom
// keeps it that way.
function xArticlePage({
  body,
  declaredWords,
  itemprop = "itemProp",
}: {
  body: string;
  declaredWords?: number;
  itemprop?: string;
}): string {
  const chrome = `
    <div><span>Log in</span><span>Sign up</span>
      <h2>Log in or sign up for X</h2>
      <p>See what's happening and join the conversation.</p>
      <p>Continue with phone</p><p>Log in with username or email</p>
    </div>`;
  const replies = `
    <ul>
      <li><article><p>@thedankoe I can't wait to bookmark this and then never read it.</p></article></li>
      <li><article><p>@thedankoe A step ahead of you lol</p></article></li>
    </ul>`;
  const declared =
    declaredWords === undefined
      ? ""
      : `<meta ${itemprop}="wordCount" content="${declaredWords}"/>`;
  return `<html><head><title>DAN KOE on X: "https://t.co/0XEnmV18FZ" / X</title></head>
    <body>${chrome}
      <div ${itemprop === "itemProp" ? "itemScope" : "itemscope"}=""
           ${itemprop === "itemProp" ? "itemType" : "itemtype"}="https://schema.org/Article">
        ${declared}
        <img ${itemprop}="image" alt="Article cover image" src="https://pbs.twimg.com/media/cover.jpg"/>
        <h1 ${itemprop}="headline">The Art Of Strategic Thinking</h1>
        <span class="sr-only" ${itemprop}="author publisher">
          <link ${itemprop}="url" href="https://x.com/thedankoe"/>
          <span ${itemprop}="name">DAN KOE</span>
        </span>
        <div><span>188</span><span>1.2K</span><span>9.7K</span><span>21K</span></div>
        <div>${body}</div>
      </div>
      ${replies}
    </body></html>`;
}

// Long enough that Readability keeps the Article rather than discarding the
// page as a fragment, and long enough to outweigh the chrome around it.
const X_PROSE = Array.from(
  { length: 8 },
  (_, i) =>
    `<p>Paragraph ${i + 1}. Strategy is getting yourself into a superior ` +
    `position, while at the same time making sure your opponent is in a ` +
    `worse one, move by move, until the gap is wide enough that tactics ` +
    `start appearing on their own without being reached for.</p>`,
).join("");

const X_URL = "https://x.com/thedankoe/status/2086197754452377955";

test("an X Article takes its title and byline from the microdata, not the tab title", async () => {
  const { title, byline } = await extractXArticle(
    xArticlePage({ body: X_PROSE }),
    X_URL,
  );
  assert.equal(title, "The Art Of Strategic Thinking");
  assert.equal(byline, "DAN KOE");
});

test("X's lowercase microdata spelling is read the same as React's camelCase", async () => {
  const { title, byline } = await extractXArticle(
    xArticlePage({ body: X_PROSE, itemprop: "itemprop" }),
    X_URL,
  );
  assert.equal(title, "The Art Of Strategic Thinking");
  assert.equal(byline, "DAN KOE");
});

test("the sign-in panel and the replies are left out of an imported Article", async () => {
  const { content } = await extractXArticle(xArticlePage({ body: X_PROSE }), X_URL);
  assert.match(content, /Strategy is getting yourself into a superior position/);
  assert.doesNotMatch(content, /Log in or sign up/);
  assert.doesNotMatch(content, /never read it/);
  assert.doesNotMatch(content, /A step ahead of you/);
});

test("an X post that is not an Article is refused rather than imported as chrome", async () => {
  await assert.rejects(
    extractXArticle(
      `<html><head><title>Xenomayo on X</title></head><body>
        <div><h2>Log in or sign up for X</h2>
        <p>See what's happening and join the conversation.</p>
        <p>Continue with phone</p><p>Log in with username or email</p>
        <p>Relevant people</p></div>
        <article><p>I can't wait to bookmark this and then never read it.</p></article>
      </body></html>`,
      "https://x.com/i/status/2086299599606857733",
    ),
    /post rather than an Article/,
  );
});

test("an Article that came through only in part is refused, not saved short", async () => {
  await assert.rejects(
    extractXArticle(xArticlePage({ body: X_PROSE, declaredWords: 5000 }), X_URL),
    /Only part of that X Article came through/,
  );
});

test("an Article whose length matches what X declared is accepted", async () => {
  const { content } = await extractXArticle(
    xArticlePage({ body: X_PROSE, declaredWords: 300 }),
    X_URL,
  );
  assert.match(content, /Paragraph 1\./);
});

test("headings, blockquotes and marks survive X's Article markup", async () => {
  const { content, formatting } = await extractXArticle(
    xArticlePage({
      body:
        X_PROSE +
        "<h3>The nine traits of a master strategist</h3>" +
        "<blockquote><p>Tactics flow from a superior position.</p></blockquote>" +
        '<p>It is <b>position</b> that matters, not <i>motion</i>, as ' +
        '<a href="https://example.com/fischer">Fischer</a> had it.</p>',
    }),
    X_URL,
  );
  const types = formatting!.blocks.map((b) => b.type);
  assert.ok(types.includes("heading3"), `expected a heading3, got ${types.join(", ")}`);
  assert.ok(types.includes("blockquote"), `expected a blockquote, got ${types.join(", ")}`);
  const kinds = formatting!.spans.map((s) => s.type);
  for (const kind of ["bold", "italic", "link"]) {
    assert.ok(kinds.includes(kind as "bold"), `expected a ${kind} span`);
  }
  const link = formatting!.spans.find((s) => s.type === "link");
  assert.equal(content.slice(link!.start, link!.end), "Fischer");
  assert.equal(link!.href, "https://example.com/fischer");
});
