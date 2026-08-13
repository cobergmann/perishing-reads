import { chromium } from "playwright";
import { parseHTML } from "linkedom";
import { buildContent } from "./formatting";
import type { IngestResult } from "./ingestion";

const CONTENT_SELECTOR =
  '[data-testid="tweetText"], [data-testid="twitter-article-title"]';

// Runs inside the rendered page via page.evaluate() — must be self-contained,
// no closures over the outer module. X only puts the title/body text in the
// DOM after its client-side JS runs, so a plain fetch() never sees it; this
// walks the DOM the way a real browser would.
//
// This only cleans up X's markup and hands back plain HTML — it does NOT
// parse formatting itself. extractFromXUrl() below runs that HTML through
// the same buildContent() used for regular URL/HTML imports, so there's one
// formatting parser for every source, not a second copy living in here.
function extractFromDom() {
  const CTA_STRINGS = [
    "Want to publish your own Article?",
    "Show this thread",
    "Show more",
  ];
  const LEAF_SELECTOR = "div, p, li, h1, h2, h3, blockquote";

  const titleEl = document.querySelector(
    '[data-testid="twitter-article-title"]',
  );
  const authorEl = document.querySelector('[data-testid="User-Name"]');
  const author = authorEl
    ? (authorEl.textContent || "").replace(/@\S+/g, "").trim()
    : "";

  let title: string;
  let container: Element | null;

  if (titleEl) {
    title = titleEl.textContent?.trim() || "Untitled X Article";
    container = titleEl.parentElement?.parentElement?.parentElement ?? titleEl;
  } else {
    const tweetTexts = Array.from(
      document.querySelectorAll('[data-testid="tweetText"]'),
    );
    if (tweetTexts.length === 0) return null;
    title = (tweetTexts[0].textContent || "Untitled X post").trim().slice(0, 80);
    container = document.querySelector('article[data-testid="tweet"]');
  }
  if (!container) return null;

  // Real content photos live under pbs.twimg.com/media/ (avatars are under
  // profile_images/). X also marks its own hero/banner image with this exact
  // alt text, and for Articles it always sits before the title — both are
  // decoration, not body content, so both get excluded.
  function isContentImage(el: Element): boolean {
    const src = (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src;
    if (!src || !src.includes("pbs.twimg.com/media/")) return false;
    if (el.getAttribute("alt") === "Article cover image") return false;
    if (titleEl) {
      const pos = titleEl.compareDocumentPosition(el);
      if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    }
    return true;
  }

  if (titleEl) titleEl.remove();

  container.querySelectorAll("img").forEach((img) => {
    if (!isContentImage(img)) img.remove();
  });

  // Strip noise (empty/count/CTA/duplicate text) and rename leaf text <div>s
  // to <p> — X doesn't use real <p> tags, but buildContent()'s selector
  // expects them. The page is torn down right after this call, so mutating
  // it directly (instead of a defensive clone) is safe.
  const seen = new Set<string>();
  let hasText = false;
  container.querySelectorAll(LEAF_SELECTOR).forEach((el) => {
    if (!el.isConnected || el.querySelector(LEAF_SELECTOR)) return;
    const text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (
      text.length < 2 ||
      /^[\d.,]+[KkMm]?$/.test(text) ||
      CTA_STRINGS.some((cta) => text.includes(cta)) ||
      seen.has(text)
    ) {
      el.remove();
      return;
    }
    seen.add(text);
    hasText = true;
    if (el.tagName === "DIV") {
      const p = document.createElement("p");
      p.innerHTML = el.innerHTML;
      el.replaceWith(p);
    }
  });

  if (!hasText) return null;
  return { title, author, html: container.innerHTML };
}

export async function extractFromXUrl(url: string): Promise<IngestResult> {
  const authToken = process.env.X_AUTH_TOKEN;
  const ct0 = process.env.X_CT0;
  if (!authToken || !ct0) {
    throw new Error(
      "X session isn't configured — set X_AUTH_TOKEN and X_CT0 in .env (see README) to import from X.",
    );
  }

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      viewport: { width: 1280, height: 900 },
    });
    await context.addCookies([
      { name: "auth_token", value: authToken, domain: ".x.com", path: "/" },
      { name: "ct0", value: ct0, domain: ".x.com", path: "/" },
    ]);

    const page = await context.newPage();
    let response;
    try {
      response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 20000,
      });
    } catch {
      throw new Error(
        "Couldn't reach that X URL — check the address and your connection.",
      );
    }
    if (!response || !response.ok()) {
      throw new Error(
        `X returned an error (${response?.status() ?? "no response"}) loading that post.`,
      );
    }

    try {
      // A cold headless context with no cached JS/service worker can take
      // X's SPA 20-30s to hydrate down to the tweet/article content —
      // observed up to ~29s against a real account, hence the wide margin.
      await page.waitForSelector(CONTENT_SELECTOR, { timeout: 45000 });
    } catch {
      throw new Error(
        "This looked like an X login page rather than a post — your stored session (X_AUTH_TOKEN / X_CT0) has probably expired. Re-copy it from a logged-in browser and try again.",
      );
    }

    const extracted = await page.evaluate(extractFromDom);
    if (!extracted) {
      throw new Error("Couldn't extract any text from this X post.");
    }

    const { document: contentDoc } = parseHTML(`<div id="root">${extracted.html}</div>`);
    const root = contentDoc.getElementById("root")!;
    const { content, formatting } = buildContent(root, url);

    return {
      title: extracted.title,
      byline: extracted.author || null,
      content,
      formatting,
    };
  } finally {
    await browser.close();
  }
}
