// Translating between the rendered text layer and offsets in the stored text.
//
// Everything here is the DOM half of lib/pdf-text.ts: that module decides
// where each piece of a page's text lands, this one connects those positions
// to the spans a user actually selects and to the rectangles a highlight is
// painted with.

import { assemblePage, type PieceRange, type TextPiece } from "@/lib/pdf-text";

export type PageTextMap = {
  spans: HTMLElement[];
  ranges: PieceRange[];
  text: string;
};

// pdf.js normally emits one span per text piece, but a tagged PDF nests them
// inside `span.markedContent` wrappers. Taking only spans that contain no
// span themselves gives the leaves either way — and counting a wrapper as
// well as its child would double every character in the page.
function leafSpans(textLayerEl: HTMLElement): HTMLElement[] {
  return Array.from(textLayerEl.querySelectorAll<HTMLElement>("span")).filter(
    (span) => span.querySelector("span") === null,
  );
}

export function buildPageTextMap(textLayerEl: HTMLElement): PageTextMap {
  const spans = leafSpans(textLayerEl);
  const pieces: TextPiece[] = spans.map((span) => ({
    text: span.textContent ?? "",
    endsLine: span.hasAttribute("data-eol"),
  }));
  const { text, ranges } = assemblePage(pieces);
  return { spans, ranges, text };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// How far into a span's own text a DOM position sits. A selection endpoint
// can land on the text node itself or on the span element (with a child
// index), depending on how the browser resolved the drag.
function charOffsetWithinSpan(span: HTMLElement, node: Node, offset: number): number {
  if (node === span) {
    let total = 0;
    for (let i = 0; i < offset && i < span.childNodes.length; i++) {
      total += span.childNodes[i].textContent?.length ?? 0;
    }
    return total;
  }
  return offset;
}

function spanOf(map: PageTextMap, node: Node): HTMLElement | null {
  const element =
    node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  const span = element?.closest<HTMLElement>("span") ?? null;
  return span && map.spans.includes(span) ? span : null;
}

// A position in the page's assembled text, or null when the point isn't on
// text at all (the margin, a figure, the gap between spans).
//
// The result is clamped into the piece's own range because a piece can be
// shorter in the assembled text than in the DOM: leading and trailing
// whitespace is trimmed off each typeset line, and a soft hyphen is dropped
// outright.
export function offsetAtPoint(
  map: PageTextMap,
  node: Node,
  offset: number,
): number | null {
  const span = spanOf(map, node);
  if (!span) return null;
  const index = map.spans.indexOf(span);
  if (index === -1) return null;

  const range = map.ranges[index];
  return clamp(range.start + charOffsetWithinSpan(span, node, offset), range.start, range.end);
}

// The last position on the page, used when a selection runs off the end of
// one page and onto the next.
export function endOfPage(map: PageTextMap): number {
  return map.text.length;
}

export type PaintRect = { top: number; left: number; width: number; height: number };

// The rectangles covering a page-local offset range, in coordinates relative
// to the page element — one per visual line the range crosses.
export function rectsForOffsets(
  map: PageTextMap,
  pageEl: HTMLElement,
  from: number,
  to: number,
): PaintRect[] {
  const start = locate(map, from, "start");
  const end = locate(map, to, "end");
  if (!start || !end) return [];

  const range = document.createRange();
  try {
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
  } catch {
    // Endpoints resolved out of order — nothing sensible to paint.
    return [];
  }

  const pageRect = pageEl.getBoundingClientRect();
  return Array.from(range.getClientRects())
    // Zero-width rects come from line boundaries rather than from glyphs;
    // painting them puts stray marks in the margin.
    .filter((rect) => rect.width > 0.5 && rect.height > 0.5)
    .map((rect) => ({
      top: rect.top - pageRect.top,
      left: rect.left - pageRect.left,
      width: rect.width,
      height: rect.height,
    }));
}

// Turns an offset in the assembled page text back into a DOM position.
// `edge` decides what happens when the offset falls exactly between two
// pieces — a range's start belongs to the following piece, its end to the
// preceding one, so that a highlight doesn't visually spill into the gap.
function locate(
  map: PageTextMap,
  offset: number,
  edge: "start" | "end",
): { node: Node; offset: number } | null {
  for (let i = 0; i < map.spans.length; i++) {
    const range = map.ranges[i];
    if (range.end === range.start) continue;

    const contains =
      edge === "start"
        ? offset >= range.start && offset < range.end
        : offset > range.start && offset <= range.end;
    if (!contains) continue;

    const span = map.spans[i];
    const textNode = span.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
      return { node: span, offset: edge === "start" ? 0 : span.childNodes.length };
    }
    const within = clamp(
      offset - range.start,
      0,
      textNode.textContent?.length ?? 0,
    );
    return { node: textNode, offset: within };
  }
  return null;
}
