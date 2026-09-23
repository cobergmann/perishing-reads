import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { buildContent, type Formatting } from "./formatting";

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
  unwrapLegacyInlineTags(document as unknown as Document);
  const reader = new Readability(document as unknown as Document, {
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

export async function extractFromUrl(url: string): Promise<IngestResult> {
  if (isXUrl(url)) {
    throw new Error(
      "X import isn't supported yet — paste the text directly instead.",
    );
  }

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
  return extractReadableArticle(html, url);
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
