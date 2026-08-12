import { chromium } from "playwright";
import type { IngestResult } from "./ingestion";

const CONTENT_SELECTOR =
  '[data-testid="tweetText"], [data-testid="twitter-article-title"]';

// Runs inside the rendered page via page.evaluate() — must be self-contained,
// no closures over the outer module. X only puts the title/body text in the
// DOM after its client-side JS runs, so a plain fetch() never sees it; this
// walks the DOM the way a real browser would.
function extractFromDom() {
  const CTA_STRINGS = [
    "Want to publish your own Article?",
    "Show this thread",
    "Show more",
  ];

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

  const seen = new Set<string>();
  const paragraphs: string[] = [];
  container
    .querySelectorAll("div, p, li, h1, h2, h3, blockquote")
    .forEach((el) => {
      if (titleEl && (el === titleEl || titleEl.contains(el))) return;
      const hasBlockChild = Array.from(el.children).some((c) =>
        ["DIV", "P", "LI", "H1", "H2", "H3", "BLOCKQUOTE"].includes(c.tagName),
      );
      if (hasBlockChild) return;

      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length < 2) return;
      if (/^[\d.,]+[KkMm]?$/.test(text)) return; // like/reply/view counts
      if (CTA_STRINGS.some((cta) => text.includes(cta))) return;
      if (seen.has(text)) return;
      seen.add(text);
      paragraphs.push(text);
    });

  if (paragraphs.length === 0) return null;
  return { title, author, content: paragraphs.join("\n\n") };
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

    return {
      title: extracted.title,
      byline: extracted.author || null,
      content: extracted.content,
    };
  } finally {
    await browser.close();
  }
}
