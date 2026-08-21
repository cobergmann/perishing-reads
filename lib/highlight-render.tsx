import type { ReactNode } from "react";
import type { Highlight } from "@prisma/client";
import type { Block, BlockType, Formatting, InlineSpan } from "./formatting";
import { ArticleImage } from "@/app/items/[id]/article-image";
import { highlightAnchorId } from "./highlight-anchor";

const IMAGE_PATTERN = /^!\[([^\]]*)\]\((.+)\)$/;

type FinalSegment = {
  start: number;
  end: number;
  text: string;
  highlightIds?: string[];
  bold?: boolean;
  italic?: boolean;
  href?: string;
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

// Splits a paragraph's text into the smallest set of runs across which both
// the active highlights and the active formatting marks (bold/italic/link)
// stay constant — highlight ranges and formatting spans are independent
// range lists over the same offset space, so a run boundary can come from
// either.
//
// Highlight ranges can also overlap one another: the same words highlighted
// twice, or a phrase highlighted inside an already-highlighted sentence. A
// run therefore records *every* highlight covering it rather than the first
// one to claim it. Letting one highlight swallow the others would leave rows
// in the database with nothing drawn for them, and deleting the one that was
// drawn would make a swallowed one reappear on the next load.
function buildSegments(
  paraText: string,
  paraStart: number,
  highlights: Highlight[],
  spans: InlineSpan[],
): FinalSegment[] {
  const paraEnd = paraStart + paraText.length;

  const localHighlights = highlights
    .filter((h) => h.startOffset < paraEnd && h.endOffset > paraStart)
    .map((h) => ({
      id: h.id,
      localStart: clamp(h.startOffset - paraStart, 0, paraText.length),
      localEnd: clamp(h.endOffset - paraStart, 0, paraText.length),
    }))
    .filter((h) => h.localStart < h.localEnd);

  const localSpans = spans
    .filter((s) => s.start < paraEnd && s.end > paraStart)
    .map((s) => ({
      type: s.type,
      href: s.href,
      localStart: clamp(s.start - paraStart, 0, paraText.length),
      localEnd: clamp(s.end - paraStart, 0, paraText.length),
    }));

  const boundaries = new Set<number>([0, paraText.length]);
  localHighlights.forEach((h) => {
    boundaries.add(h.localStart);
    boundaries.add(h.localEnd);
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
    // Every endpoint of every highlight is a run boundary, so a highlight
    // covers all of a run or none of it — never part.
    const covering = localHighlights
      .filter((h) => h.localStart <= a && h.localEnd >= b)
      // Narrowest first: it is the most specific highlight the reader can
      // mean when they tap this run, so it is the one the popover acts on.
      .sort((x, y) => x.localEnd - x.localStart - (y.localEnd - y.localStart));
    const bold = localSpans.some((s) => s.type === "bold" && s.localStart <= a && s.localEnd >= b);
    const italic = localSpans.some(
      (s) => s.type === "italic" && s.localStart <= a && s.localEnd >= b,
    );
    const link = localSpans.find((s) => s.type === "link" && s.localStart <= a && s.localEnd >= b);
    result.push({
      start: a,
      end: b,
      text,
      highlightIds: covering.length > 0 ? covering.map((h) => h.id) : undefined,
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
  if (seg.highlightIds && seg.highlightIds.length > 0) {
    const highlightIds = seg.highlightIds;
    // A single highlight can split into multiple <mark>s — where it crosses
    // a formatting boundary (e.g. plain text into a <strong> run), and where
    // another highlight starts or ends inside it. The anchor id (used by the
    // highlights page's jump-to-highlight link) must stay unique, so it goes
    // on the first mark carrying a given highlight and nowhere else; a run
    // covered by several highlights anchors whichever is still unanchored.
    const anchorId = highlightIds.find((id) => !anchoredHighlightIds.has(id));
    if (anchorId) anchoredHighlightIds.add(anchorId);
    return (
      <mark
        key={key}
        id={anchorId ? highlightAnchorId(anchorId) : undefined}
        className="highlight"
        // The narrowest highlight is what a tap acts on; the full list is
        // what lets the reader tell that a run is still covered by another
        // highlight after one of them is deleted.
        data-highlight-id={highlightIds[0]}
        data-highlight-ids={highlightIds.join(" ")}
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
        node: <ArticleImage key={para.start} src={src} alt={alt} />,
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
