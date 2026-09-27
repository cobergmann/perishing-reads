import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { buildContent, type Formatting } from "./formatting";
import { countWords } from "./word-count";

export type IngestResult = {
  title: string;
  byline: string | null;
  content: string;
  formatting?: Formatting;
};

// Readability rebuilds <br><br>-separated prose into paragraphs, but it stops
// accumulating a paragraph at the first child it does not recognise as
// phrasing content — and its phrasing list covers only the modern inline
// tags. The legacy presentational ones below are absent from it, so a
// sentence containing `<a href="..."><u>text</u></a>` has its paragraph
// closed early and the link, plus everything after it to the end of the
// paragraph, is left stranded outside any block. Pages written in that older
// style put every link inside a <u> or <font>, so the loss is not occasional:
// it is every link on the page and the remainder of every sentence carrying
// one.
//
// These tags carry no meaning our reader renders — bold, italic and links are
// the only marks it draws — so swapping them for <span> costs nothing and
// leaves Readability able to see straight through them. Done here, before
// Readability parses, so paragraphs come out whole with their original
// spacing intact, rather than being stitched back together afterwards.
const LEGACY_INLINE_SELECTOR = "u, font, s, strike, big, tt, nobr, acronym, blink";

function unwrapLegacyInlineTags(document: Document): void {
  for (const el of Array.from(document.querySelectorAll(LEGACY_INLINE_SELECTOR))) {
    const span = document.createElement("span");
    while (el.firstChild) span.appendChild(el.firstChild);
    el.parentNode?.replaceChild(span, el);
  }
}

export async function extractReadableArticle(
  html: string,
  url: string,
): Promise<IngestResult> {
  const { document } = parseHTML(html);
  return readDocument(document as unknown as Document, url);
}

// Readability rewrites the document as it scores it, so anything a caller
// wants to read off the original markup has to be read before this runs —
// which is the whole reason the parse is split out of it (see
// extractXArticle, which needs X's microdata and would otherwise have to
// parse half a megabyte of HTML a second time to get it).
function readDocument(document: Document, url: string): IngestResult {
  unwrapLegacyInlineTags(document);
  const reader = new Readability(document, {
    charThreshold: 200,
  });
  const article = reader.parse();

  if (!article || !article.content) {
    throw new Error(
      "Could not extract readable content from this page — try pasting the text directly instead.",
    );
  }

  const { document: contentDoc } = parseHTML(`<div id="root">${article.content}</div>`);
  const root = contentDoc.getElementById("root")!;
  const { content, formatting } = buildContent(root, url);

  return {
    title: article.title?.trim() || url || "Untitled",
    byline: article.byline?.trim() || null,
    content,
    formatting,
  };
}

function isXUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host === "x.com" || host === "twitter.com";
  } catch {
    return false;
  }
}

// X used to be unreachable from a server: a post arrived as an empty app
// shell and only became text once its JavaScript had run. The import that
// worked around that drove a headless Chromium, which is why it was cut
// (804725b) — a browser binary does not fit in a serverless function. X has
// since rewritten its logged-out web view to render on the server, and a
// plain fetch carrying no cookies, no token and no browser now returns the
// whole Article in the first response, wrapped in schema.org microdata.
//
// Only Articles — X's long-form posts — are worth taking. An ordinary post
// is server-rendered too, but it is a few dozen words standing against a
// page of login prompts and replies, and Readability quite correctly scores
// the chrome higher; importing one yields "Log in or sign up for X". So a
// link to one is turned away below with a message instead.
const X_ARTICLE_ITEMTYPE = "https://schema.org/Article";

const X_NOT_AN_ARTICLE =
  "That X link is a post rather than an Article. Only X's long-form " +
  "Articles can be imported — use Paste text for an ordinary post.";

// linkedom keeps an attribute's source spelling instead of lowercasing it the
// way an HTML parser must, and its attribute selectors then match neither
// spelling: on a page React rendered as `itemProp="headline"`, both
// `[itemprop="headline"]` and `[itemProp="headline"]` select nothing. So the
// attribute names are compared here instead, which has the side benefit of
// still working if X ever emits the lowercase spelling.
function attrCaseInsensitive(el: Element, name: string): string | null {
  for (const attr of el.getAttributeNames()) {
    if (attr.toLowerCase() === name) return el.getAttribute(attr);
  }
  return null;
}

// itemprop holds a space-separated list — X marks its author span
// `itemProp="author publisher"` — so this matches a member of that list, not
// the whole attribute. The property names themselves are compared exactly:
// they come from schema.org's vocabulary, which is case-sensitive.
function findItemprop(root: ParentNode, selector: string, prop: string): Element | null {
  for (const el of Array.from(root.querySelectorAll(selector))) {
    const value = attrCaseInsensitive(el, "itemprop");
    if (value !== null && value.split(/\s+/).includes(prop)) return el;
  }
  return null;
}

type XArticleMeta = {
  title: string | null;
  byline: string | null;
  declaredWords: number | null;
};

// Null when the page carries no Article microdata — which is how an ordinary
// post is told apart from an Article. X emits the block twice, once per
// server-rendered chunk; the two are identical, so the first will do.
function readXArticleMicrodata(document: Document): XArticleMeta | null {
  const root = Array.from(document.querySelectorAll("div")).find(
    (el) => attrCaseInsensitive(el, "itemtype") === X_ARTICLE_ITEMTYPE,
  );
  if (!root) return null;

  const headline = findItemprop(root, "h1, h2", "headline")?.textContent?.trim();
  const authorScope = findItemprop(root, "span, div", "author");
  const name = authorScope
    ? findItemprop(authorScope, "span, div", "name")?.textContent?.trim()
    : undefined;
  const declared = findItemprop(root, "meta", "wordCount")?.getAttribute("content");
  const declaredWords = Number(declared ?? NaN);

  return {
    title: headline || null,
    byline: name || null,
    declaredWords: Number.isFinite(declaredWords) ? declaredWords : null,
  };
}

export async function extractXArticle(html: string, url: string): Promise<IngestResult> {
  const { document } = parseHTML(html);
  const doc = document as unknown as Document;

  const meta = readXArticleMicrodata(doc);
  if (!meta) throw new Error(X_NOT_AN_ARTICLE);

  const result = readDocument(doc, url);

  // X states the Article's length itself, so there is a figure to check the
  // extraction against — and it is worth checking. Readability returns the
  // highest-scoring node on the page, and on an Article with few replies
  // there is no guarantee that node is the Article rather than the reply
  // column or the sign-in panel. Without this the wrong node would be saved
  // as a perfectly readable-looking item and only be noticed on opening it.
  //
  // Half is a deliberately loose floor. The two counts disagree by well
  // under a percent when extraction works — they tokenise slightly
  // differently — so nothing near half is a near miss.
  if (meta.declaredWords !== null && countWords(result.content) < meta.declaredWords / 2) {
    throw new Error(
      "Only part of that X Article came through — paste the text directly instead.",
    );
  }

  // On a /status/ URL Readability reads the browser tab's title, which is
  // always "<Author> (@handle) on X" and never the Article's own headline,
  // and finds no byline at all. The microdata carries both, so it wins.
  return {
    ...result,
    title: meta.title ?? result.title,
    byline: meta.byline ?? result.byline,
  };
}

export async function extractFromUrl(url: string): Promise<IngestResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
    });
  } catch {
    throw new Error(
      "Couldn't reach that URL. Check the address, or paste the text directly instead.",
    );
  }

  if (!response.ok) {
    throw new Error(
      `That URL returned an error (${response.status}). It may require a login or block automated requests — try pasting the text instead.`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("html")) {
    throw new Error(
      "That URL didn't return an HTML page. If it's a PDF, use the PDF upload option instead.",
    );
  }

  const html = await response.text();
  return isXUrl(url) ? extractXArticle(html, url) : extractReadableArticle(html, url);
}

// PDFs are no longer flattened to text on the server: they're rendered as
// real pages in the browser by pdf.js, which also extracts their text (see
// lib/pdf-client.ts). Nothing server-side needs to parse a PDF any more.

export function extractFromText(text: string, fallbackTitle: string): IngestResult {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    throw new Error("Pasted text is empty.");
  }

  const paragraphs = normalized.includes("\n\n")
    ? normalized
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : normalized
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean);

  return {
    title: fallbackTitle,
    byline: null,
    content: paragraphs.join("\n\n"),
  };
}
