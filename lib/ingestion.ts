import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { PDFParse } from "pdf-parse";

export type IngestResult = {
  title: string;
  byline: string | null;
  content: string;
};

const BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, h5, h6, pre";

function firstFromSrcset(srcset: string | null): string | null {
  if (!srcset) return null;
  return srcset.split(",")[0]?.trim().split(/\s+/)[0] || null;
}

// Lazy-loaded images often leave `src` as a blank placeholder and stash the
// real URL in one of these instead.
function resolveImgSrc(el: Element, baseUrl?: string): string | null {
  const raw =
    el.getAttribute("src") ||
    el.getAttribute("data-src") ||
    el.getAttribute("data-original") ||
    el.getAttribute("data-lazy-src") ||
    firstFromSrcset(el.getAttribute("srcset")) ||
    firstFromSrcset(el.getAttribute("data-srcset"));
  if (!raw || raw.startsWith("data:")) return null;
  try {
    return new URL(raw, baseUrl).toString();
  } catch {
    return null;
  }
}

// A leading image before any body text is treated as a decorative hero/cover
// image and dropped; images inline with the text are kept in place.
function htmlToParagraphs(html: string, baseUrl?: string): string {
  const { document } = parseHTML(`<div id="root">${html}</div>`);
  const root = document.getElementById("root")!;
  const blocks: string[] = [];
  const seenImages = new Set<string>();
  let sawText = false;

  root.querySelectorAll(`${BLOCK_SELECTOR}, img`).forEach((el) => {
    if (el.tagName === "IMG") {
      if (!sawText) return;
      const src = resolveImgSrc(el, baseUrl);
      if (!src || seenImages.has(src)) return;
      seenImages.add(src);
      const alt = (el.getAttribute("alt") || "").replace(/[[\]]/g, "").trim();
      blocks.push(`![${alt}](${src})`);
      return;
    }
    const text = el.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (!text) return;
    blocks.push(text);
    sawText = true;
  });

  return blocks.join("\n\n");
}

async function extractReadableArticle(
  html: string,
  url?: string,
): Promise<IngestResult> {
  const { document } = parseHTML(html);
  const reader = new Readability(document as unknown as Document, {
    charThreshold: 200,
  });
  const article = reader.parse();

  if (!article || !article.content) {
    throw new Error(
      "Could not extract readable content from this page — try pasting the text directly instead.",
    );
  }

  return {
    title: article.title?.trim() || url || "Untitled",
    byline: article.byline?.trim() || null,
    content: htmlToParagraphs(article.content, url),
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
    const { extractFromXUrl } = await import("./x-ingestion");
    return extractFromXUrl(url);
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
      "Couldn't reach that URL. Check the address, or paste the HTML/text directly instead.",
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

export async function extractFromHtml(html: string): Promise<IngestResult> {
  return extractReadableArticle(html);
}

export async function extractFromPdf(
  data: Buffer | Uint8Array,
  fallbackTitle: string,
): Promise<IngestResult> {
  const parser = new PDFParse({ data });
  try {
    // pdf-parse doesn't support concurrent calls against the same parser
    // instance (Promise.all here throws a DataCloneError deep in pdf.js'
    // worker messaging) — these must run sequentially.
    const info = await parser.getInfo().catch(() => null);
    const text = await parser.getText();

    const rawTitle = info?.info?.Title?.trim();
    const rawAuthor = info?.info?.Author?.trim();

    const content = text.text
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .split("\n\n")
      .map((p) => p.trim())
      .filter((p) => p.length > 0)
      .join("\n\n");

    if (!content) {
      throw new Error(
        "No extractable text was found in this PDF — it may be a scanned/image PDF, which isn't supported yet.",
      );
    }

    return {
      title: rawTitle || fallbackTitle,
      byline: rawAuthor || null,
      content,
    };
  } finally {
    await parser.destroy();
  }
}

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
