import type { ReactNode } from "react";
import type { Block, BlockType, Formatting, InlineSpan } from "./formatting";
import { ArticleImage } from "@/app/items/[id]/article-image";
import { highlightAnchorId } from "./highlight-anchor";
import { clamp } from "./clamp";

const IMAGE_PATTERN = /^!\[([^\]]*)\]\((.+)\)$/;

/**
 * The only part of a highlight this renderer needs: where it starts, where it
 * ends, and what to call it.
 *
 * Structural rather than Prisma's `Highlight` so the same function serves the
 * server's rows and the local store's copies without either being converted
 * into the other's shape first. That is the whole point — highlights are
 * anchored by character offset, so two renderers disagreeing by one character
 * would paint over the wrong words, and would look entirely plausible doing
 * it. There is one renderer, and this is the shape it asks for.
 */
export type AnchoredHighlight = {
  id: string;
  startOffset: number;
  endOffset: number;
  /**
   * Not drawn here — only its presence is. A highlight carrying a note gets a
   * thin rule under it, so the reader can tell there is something to open
   * before they open it. The text itself is read in the popover.
   */
  note?: string | null;
};

type FinalSegment = {
  start: number;
  end: number;
  text: string;
  highlightIds?: string[];
  hasNote?: boolean;
  bold?: boolean;
  italic?: boolean;
  href?: string;
};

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
  highlights: AnchoredHighlight[],
  spans: InlineSpan[],
): FinalSegment[] {
  const paraEnd = paraStart + paraText.length;

  const localHighlights = highlights
    .filter((h) => h.startOffset < paraEnd && h.endOffset > paraStart)
    .map((h) => ({
      id: h.id,
      hasNote: Boolean(h.note),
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
      // Only the highlight a tap would act on — the narrowest one. Where a
      // plain highlight sits inside an annotated one, the nested run is left
      // unruled: a rule there would promise a note that tapping it does not
      // open. The outer highlight keeps its rule on the runs it holds alone.
      hasNote: covering[0]?.hasNote,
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
        data-has-note={seg.hasNote ? "" : undefined}
      >
        {inner}
      </mark>
    );
  }
  return <span key={key}>{inner}</span>;
}

// How each kind of block is drawn. Headings start at <h2> because the
// article's own title is the page's <h1>.
const BLOCK_STYLE: Record<BlockType, { tag: "h2" | "h3" | "h4" | "p"; className: string }> = {
  heading1: { tag: "h2", className: "mt-8 mb-4 font-reading text-xl font-medium" },
  heading2: { tag: "h3", className: "mt-6 mb-3 font-reading text-lg font-medium" },
  heading3: { tag: "h4", className: "mt-6 mb-3 font-reading text-base font-medium" },
  blockquote: {
    tag: "p",
    className: "mb-3 font-reading text-lg leading-relaxed text-muted last:mb-0",
  },
};

const PARAGRAPH_STYLE = {
  tag: "p",
  className: "mb-5 font-reading text-lg leading-relaxed",
} as const;

type RenderedItem = {
  key: number;
  blockType?: BlockType;
  node: ReactNode;
};

export function renderParagraphs(
  content: string,
  highlights: AnchoredHighlight[],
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

    // data-para-start is what a released selection is measured against, so it
    // goes on every block that holds highlightable text — an image does not.
    const { tag: Tag, className } = blockType
      ? BLOCK_STYLE[blockType]
      : PARAGRAPH_STYLE;

    return {
      key: para.start,
      blockType,
      node: (
        <Tag key={para.start} data-para-start={para.start} className={className}>
          {rendered}
        </Tag>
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
