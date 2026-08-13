export type InlineSpan = {
  type: "bold" | "italic" | "link";
  start: number;
  end: number;
  href?: string;
};

export type BlockType = "heading1" | "heading2" | "heading3" | "blockquote";

export type Block = { start: number; type: BlockType };

export type Formatting = {
  spans: InlineSpan[];
  blocks: Block[];
};

export const BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, h5, h6, pre";

type MinimalElement = {
  tagName: string;
  nodeType: number;
  textContent: string | null;
  childNodes: ArrayLike<MinimalNode>;
  getAttribute(name: string): string | null;
  closest(selector: string): MinimalElement | null;
  querySelector(selector: string): MinimalElement | null;
};

type MinimalNode = MinimalElement | { nodeType: number; textContent: string | null };

function hasBlockDescendant(el: MinimalElement): boolean {
  return el.querySelector(BLOCK_SELECTOR) !== null;
}

export function resolveBlockType(el: MinimalElement): BlockType | null {
  const tag = el.tagName;
  if (tag === "H1") return "heading1";
  if (tag === "H2") return "heading2";
  if (tag === "H3" || tag === "H4" || tag === "H5" || tag === "H6") return "heading3";

  // Not a heading itself — but some editors (X's included) wrap a heading's
  // text in a redundant inner <div>/<p>, so the actual leaf paragraph we
  // extract from is that wrapper, not the heading tag. Look at whichever of
  // heading/blockquote is the nearer ancestor, same as blockquote already did.
  const ancestor = el.closest("h1, h2, h3, h4, h5, h6, blockquote");
  if (!ancestor) return null;
  const ancestorTag = ancestor.tagName;
  if (ancestorTag === "H1") return "heading1";
  if (ancestorTag === "H2") return "heading2";
  if (ancestorTag === "BLOCKQUOTE") return "blockquote";
  return "heading3";
}

// Builds a paragraph's flattened, whitespace-collapsed text (byte-identical
// to the old `el.textContent.replace(/\s+/g, " ").trim()`) while tracking
// bold/italic/link ranges in that same coordinate space as it goes — so span
// offsets always line up with the final text, no separate re-mapping pass.
export function extractParagraph(el: MinimalElement): {
  text: string;
  spans: InlineSpan[];
} {
  const spans: InlineSpan[] = [];
  const openStack: { type: InlineSpan["type"]; start: number; href?: string }[] = [];
  let out = "";
  let pendingSpace = false;
  let started = false;

  function appendText(raw: string) {
    for (const ch of raw) {
      if (/\s/.test(ch)) {
        if (started) pendingSpace = true;
      } else {
        if (pendingSpace) {
          out += " ";
          pendingSpace = false;
        }
        out += ch;
        started = true;
      }
    }
  }

  function closeMark(type: InlineSpan["type"]) {
    for (let i = openStack.length - 1; i >= 0; i--) {
      if (openStack[i].type === type) {
        const [open] = openStack.splice(i, 1);
        if (out.length > open.start) {
          spans.push({
            type: open.type,
            start: open.start,
            end: out.length,
            ...(open.href ? { href: open.href } : {}),
          });
        }
        return;
      }
    }
  }

  function visit(node: MinimalNode) {
    if (node.nodeType === 3) {
      appendText(node.textContent ?? "");
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as MinimalElement;
    const tag = el.tagName;
    let markType: InlineSpan["type"] | null = null;
    let href: string | undefined;
    if (tag === "STRONG" || tag === "B") markType = "bold";
    else if (tag === "EM" || tag === "I") markType = "italic";
    else if (tag === "A") {
      const h = el.getAttribute("href");
      if (h) {
        markType = "link";
        href = h;
      }
    }

    if (markType) {
      // A run of whitespace right before this tag may still be deferred
      // (not yet written to `out`) — if it eventually flushes, it lands one
      // position ahead of where we are now, so the mark's content starts
      // there, not before the space.
      const start = pendingSpace ? out.length + 1 : out.length;
      openStack.push({ type: markType, start, href });
    }
    for (let i = 0; i < el.childNodes.length; i++) visit(el.childNodes[i]);
    if (markType) closeMark(markType);
  }

  for (let i = 0; i < el.childNodes.length; i++) visit(el.childNodes[i]);

  return { text: out, spans };
}

function firstFromSrcset(srcset: string | null): string | null {
  if (!srcset) return null;
  return srcset.split(",")[0]?.trim().split(/\s+/)[0] || null;
}

function resolveImgSrc(el: MinimalElement, baseUrl?: string): string | null {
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

type QueryableRoot = {
  querySelectorAll(selector: string): ArrayLike<MinimalElement>;
};

// A leading image before any body text is treated as a decorative hero/cover
// image and dropped; images inline with the text are kept in place.
export function buildContent(
  root: QueryableRoot,
  baseUrl?: string,
): { content: string; formatting: Formatting } {
  type Item =
    | { kind: "image"; text: string }
    | { kind: "paragraph"; text: string; spans: InlineSpan[]; blockType: BlockType | null };

  const items: Item[] = [];
  const seenImages = new Set<string>();
  let sawText = false;

  const matches = root.querySelectorAll(`${BLOCK_SELECTOR}, img`);
  for (let i = 0; i < matches.length; i++) {
    const el = matches[i];

    if (el.tagName === "IMG") {
      if (!sawText) continue;
      const src = resolveImgSrc(el, baseUrl);
      if (!src || seenImages.has(src)) continue;
      seenImages.add(src);
      const alt = (el.getAttribute("alt") || "").replace(/[[\]]/g, "").trim();
      items.push({ kind: "image", text: `![${alt}](${src})` });
      continue;
    }

    if (hasBlockDescendant(el)) continue; // container — its children are visited separately

    const { text, spans } = extractParagraph(el);
    if (!text) continue;
    items.push({ kind: "paragraph", text, spans, blockType: resolveBlockType(el) });
    sawText = true;
  }

  const formatting: Formatting = { spans: [], blocks: [] };
  let offset = 0;
  const parts: string[] = [];

  items.forEach((item) => {
    const start = offset;
    parts.push(item.text);
    if (item.kind === "paragraph") {
      if (item.blockType) formatting.blocks.push({ start, type: item.blockType });
      for (const span of item.spans) {
        formatting.spans.push({ ...span, start: span.start + start, end: span.end + start });
      }
    }
    offset += item.text.length + 2;
  });

  return { content: parts.join("\n\n"), formatting };
}
