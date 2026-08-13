import type { ReactNode } from "react";
import type { Highlight } from "@prisma/client";
import type { Block, BlockType, Formatting, InlineSpan } from "./formatting";

const IMAGE_PATTERN = /^!\[([^\]]*)\]\((.+)\)$/;

type FinalSegment = {
  start: number;
  end: number;
  text: string;
  highlightId?: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

// Splits a paragraph's text into the smallest set of runs across which both
// the active highlight and the active formatting marks (bold/italic/link)
// stay constant — highlight ranges and formatting spans are independent
// range lists over the same offset space, so a run boundary can come from
// either.
function buildSegments(
  paraText: string,
  paraStart: number,
  highlights: Highlight[],
  spans: InlineSpan[],
): FinalSegment[] {
  const paraEnd = paraStart + paraText.length;

  const overlappingHighlights = highlights
    .filter((h) => h.startOffset < paraEnd && h.endOffset > paraStart)
    .map((h) => ({
      id: h.id,
      localStart: clamp(h.startOffset - paraStart, 0, paraText.length),
      localEnd: clamp(h.endOffset - paraStart, 0, paraText.length),
    }))
    .sort((a, b) => a.localStart - b.localStart);

  const baseSegments: { start: number; end: number; highlightId?: string }[] = [];
  let cursor = 0;
  for (const h of overlappingHighlights) {
    if (h.localStart < cursor) continue;
    if (h.localStart > cursor) baseSegments.push({ start: cursor, end: h.localStart });
    baseSegments.push({ start: h.localStart, end: h.localEnd, highlightId: h.id });
    cursor = h.localEnd;
  }
  if (cursor < paraText.length) baseSegments.push({ start: cursor, end: paraText.length });

  const localSpans = spans
    .filter((s) => s.start < paraEnd && s.end > paraStart)
    .map((s) => ({
      type: s.type,
      href: s.href,
      localStart: clamp(s.start - paraStart, 0, paraText.length),
      localEnd: clamp(s.end - paraStart, 0, paraText.length),
    }));

  const boundaries = new Set<number>([0, paraText.length]);
  baseSegments.forEach((s) => {
    boundaries.add(s.start);
    boundaries.add(s.end);
  });
  localSpans.forEach((s) => {
    boundaries.add(s.localStart);
    boundaries.add(s.localEnd);
  });
  const sorted = [...boundaries].sort((a, b) => a - b);

  const result: FinalSegment[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (b <= a) continue;
    const text = paraText.slice(a, b);
    if (!text) continue;
    const base = baseSegments.find((s) => s.start <= a && s.end >= b);
    const bold = localSpans.some((s) => s.type === "bold" && s.localStart <= a && s.localEnd >= b);
    const italic = localSpans.some(
      (s) => s.type === "italic" && s.localStart <= a && s.localEnd >= b,
    );
    const link = localSpans.find((s) => s.type === "link" && s.localStart <= a && s.localEnd >= b);
    result.push({
      start: a,
      end: b,
      text,
      highlightId: base?.highlightId,
      bold,
      italic,
      href: link?.href,
    });
  }
  return result;
}

function renderSegment(seg: FinalSegment, key: number, anchoredHighlightIds: Set<string>) {
  let inner: ReactNode = seg.text;
  if (seg.italic) inner = <em>{inner}</em>;
  if (seg.bold) inner = <strong>{inner}</strong>;
  if (seg.href) {
    inner = (
      <a
        href={seg.href}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        {inner}
      </a>
    );
  }
  if (seg.highlightId) {
    // A single highlight can now split into multiple <mark>s where it
    // crosses a formatting boundary (e.g. plain text into a <strong> run) —
    // the anchor id (used by the highlights page's jump-to-highlight link)
    // must stay unique, so only the first mark for a given highlight gets it.
    const isFirst = !anchoredHighlightIds.has(seg.highlightId);
    if (isFirst) anchoredHighlightIds.add(seg.highlightId);
    return (
      <mark
        key={key}
        id={isFirst ? `highlight-${seg.highlightId}` : undefined}
        className="highlight"
        data-highlight-id={seg.highlightId}
      >
        {inner}
      </mark>
    );
  }
  return <span key={key}>{inner}</span>;
}

const HEADING_CLASS: Record<string, string> = {
  heading1: "mt-8 mb-4 font-reading text-xl font-medium",
  heading2: "mt-6 mb-3 font-reading text-lg font-medium",
  heading3: "mt-6 mb-3 font-reading text-base font-medium",
};
const HEADING_TAG: Record<string, "h2" | "h3" | "h4"> = {
  heading1: "h2",
  heading2: "h3",
  heading3: "h4",
};

type RenderedItem = {
  key: number;
  blockType?: BlockType;
  node: ReactNode;
};

export function renderParagraphs(
  content: string,
  highlights: Highlight[],
  formatting?: Formatting | null,
) {
  let offset = 0;
  const paragraphs = content
    .split("\n\n")
    .map((text) => {
      const start = offset;
      offset += text.length + 2;
      return { text, start };
    })
    .filter((p) => p.text.trim().length > 0);

  const blockByStart = new Map<number, BlockType>(
    (formatting?.blocks ?? []).map((b: Block) => [b.start, b.type]),
  );
  const spans = formatting?.spans ?? [];
  const anchoredHighlightIds = new Set<string>();

  const items: RenderedItem[] = paragraphs.map((para) => {
    const imageMatch = IMAGE_PATTERN.exec(para.text.trim());
    if (imageMatch) {
      const [, alt, src] = imageMatch;
      return {
        key: para.start,
        node: (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={para.start} src={src} alt={alt} loading="lazy" className="mb-5 max-w-full" />
        ),
      };
    }

    const blockType = blockByStart.get(para.start);
    const segments = buildSegments(para.text, para.start, highlights, spans);
    const rendered = segments.map((seg, j) => renderSegment(seg, j, anchoredHighlightIds));

    if (blockType === "heading1" || blockType === "heading2" || blockType === "heading3") {
      const Tag = HEADING_TAG[blockType];
      return {
        key: para.start,
        blockType,
        node: (
          <Tag key={para.start} data-para-start={para.start} className={HEADING_CLASS[blockType]}>
            {rendered}
          </Tag>
        ),
      };
    }

    if (blockType === "blockquote") {
      return {
        key: para.start,
        blockType,
        node: (
          <p key={para.start} data-para-start={para.start} className="mb-3 font-reading text-lg leading-relaxed text-muted last:mb-0">
            {rendered}
          </p>
        ),
      };
    }

    return {
      key: para.start,
      node: (
        <p key={para.start} data-para-start={para.start} className="mb-5 font-reading text-lg leading-relaxed">
          {rendered}
        </p>
      ),
    };
  });

  // Group consecutive blockquote paragraphs into one <blockquote> — done as
  // a second pass so the per-paragraph offset math above stays untouched.
  const grouped: ReactNode[] = [];
  let i = 0;
  while (i < items.length) {
    const item = items[i];

    if (item.blockType === "blockquote") {
      const run: ReactNode[] = [];
      while (i < items.length && items[i].blockType === "blockquote") {
        run.push(items[i].node);
        i++;
      }
      grouped.push(
        <blockquote key={`bq-${item.key}`} className="mb-5 border-l-2 border-border-strong pl-4">
          {run}
        </blockquote>,
      );
      continue;
    }

    grouped.push(item.node);
    i++;
  }

  return grouped;
}
