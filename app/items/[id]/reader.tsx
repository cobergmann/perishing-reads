"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { revealHighlight, targetHighlightId } from "@/lib/highlight-anchor";
import {
  useHighlightPopover,
  type HighlightInfo,
} from "./use-highlight-popover";

function toTextPoint(
  node: Node,
  offset: number,
): { node: Text; offset: number } | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return { node: node as Text, offset };
  }
  const child = node.childNodes[offset];
  if (child) {
    if (child.nodeType === Node.TEXT_NODE) return { node: child as Text, offset: 0 };
    const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode();
    if (first) return { node: first as Text, offset: 0 };
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  let n: Node | null;
  while ((n = walker.nextNode())) last = n as Text;
  if (last) return { node: last, offset: last.textContent?.length ?? 0 };
  return null;
}

function domPointToParagraphOffset(
  paragraphEl: Element,
  node: Text,
  nodeOffset: number,
): number {
  const walker = document.createTreeWalker(paragraphEl, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current: Node | null;
  while ((current = walker.nextNode())) {
    if (current === node) return total + nodeOffset;
    total += current.textContent?.length ?? 0;
  }
  return total;
}

function getParagraphEl(node: Node): HTMLElement | null {
  const el =
    node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  return el?.closest("[data-para-start]") ?? null;
}

function lastParagraphEl(container: HTMLElement): HTMLElement | null {
  const paras = container.querySelectorAll<HTMLElement>("[data-para-start]");
  return paras.length ? paras[paras.length - 1] : null;
}

function collectRangeText(
  container: HTMLElement,
  startPara: HTMLElement,
  endPara: HTMLElement,
  localStart: number,
  localEnd: number,
): string {
  if (startPara === endPara) {
    return (startPara.textContent ?? "").slice(localStart, localEnd);
  }
  const paras = Array.from(
    container.querySelectorAll<HTMLElement>("[data-para-start]"),
  );
  const startIdx = paras.indexOf(startPara);
  const endIdx = paras.indexOf(endPara);
  if (startIdx === -1 || endIdx === -1 || startIdx > endIdx) return "";

  const parts = [(startPara.textContent ?? "").slice(localStart)];
  for (let i = startIdx + 1; i < endIdx; i++) {
    parts.push(paras[i].textContent ?? "");
  }
  parts.push((endPara.textContent ?? "").slice(0, localEnd));
  return parts.join("\n\n");
}

function trimSelection(text: string, start: number, end: number) {
  const leadTrim = text.length - text.trimStart().length;
  const trailTrim = text.length - text.trimEnd().length;
  return { text: text.trim(), start: start + leadTrim, end: end - trailTrim };
}

type SavingRect = { top: number; left: number; width: number; height: number };

// Captured once, in coordinates relative to the reader container, at the
// moment a selection is released — a plain snapshot rather than a live
// Range. The saving highlight has to survive until the refetched payload
// swaps in the real <mark>, and that re-render restructures the paragraph's DOM
// (a single text node splits into pre/mark/post nodes once it gets its
// first highlight) — a live Range's endpoints get silently re-resolved
// against whatever ends up at those node/offset pairs, which is what
// painted the highlight over the wrong word. A static snapshot has nothing
// left for that restructuring to corrupt.
function captureSavingRects(container: HTMLElement, range: Range): SavingRect[] {
  const containerRect = container.getBoundingClientRect();
  return Array.from(range.getClientRects()).map((r) => ({
    top: r.top - containerRect.top,
    left: r.left - containerRect.left,
    width: r.width,
    height: r.height,
  }));
}

export function Reader({
  itemId,
  userId,
  highlightsById,
  onChanged,
  children,
}: {
  itemId: string;
  userId: string;
  highlightsById: Record<string, HighlightInfo>;
  onChanged: () => void;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const awaitingCreateRefreshRef = useRef(false);
  const [savingRects, setSavingRects] = useState<SavingRect[] | null>(null);

  const { pending, createAndShow, showExisting, overlay } = useHighlightPopover({
    itemId,
    userId,
    highlightsById,
    onChanged,
    onUndo: () => {
      setSavingRects(null);
      awaitingCreateRefreshRef.current = false;
    },
    onDeleteExisting: (highlightId) => {
      // Make the <mark> look unhighlighted immediately instead of waiting for
      // the server round trip + refresh to confirm the deletion. This only
      // restyles the node rather than removing it from the tree: the marks
      // are owned by React (rendered server-side into `children`), so ripping
      // one out with replaceWith/removeChild here would desync the DOM from
      // React's fiber tree and crash on the next reconciliation.
      //
      // A mark can be covered by more than one highlight (the same words
      // highlighted twice, or a phrase inside a highlighted sentence), and
      // one of those going away doesn't unhighlight the text — the rest of
      // them still hold it. Such a mark keeps its colour and just re-points
      // at whichever highlight is now the narrowest one covering it.
      const marks = containerRef.current?.querySelectorAll<HTMLElement>(
        `mark[data-highlight-ids~="${CSS.escape(highlightId)}"]`,
      );
      marks?.forEach((mark) => {
        const remaining = (mark.dataset.highlightIds ?? "")
          .split(" ")
          .filter((id) => id && id !== highlightId);
        mark.dataset.highlightIds = remaining.join(" ");
        if (remaining.length > 0) {
          mark.dataset.highlightId = remaining[0];
          // The rule under a mark says a tap on it opens a note, so it has to
          // follow the highlight the tap now acts on — the one just deleted
          // may have been the annotated one, or the one taking over may be.
          if (highlightsById[remaining[0]]?.note) {
            mark.dataset.hasNote = "";
          } else {
            mark.removeAttribute("data-has-note");
          }
          return;
        }
        mark.style.background = "transparent";
        mark.style.cursor = "default";
        mark.removeAttribute("data-highlight-id");
        mark.removeAttribute("data-has-note");
      });
    },
  });

  // Arriving from the All Highlights page, the URL names a highlight to jump
  // to. The browser's own fragment scrolling only covers a full page load,
  // and even there it stops the highlight's top edge hard against the top
  // of the scroller — a client-side <Link> navigation does no scrolling at
  // all, which left the reader at the top of the article with nothing to
  // say where the highlight was. Doing it here covers both, and can centre
  // the passage rather than leaving it against the edge.
  //
  // Mount and hashchange only: the re-render after saving a highlight must
  // not drag the reader back to whatever the URL still points at.
  useEffect(() => {
    function jumpToTarget() {
      const highlightId = targetHighlightId();
      if (!highlightId) return;
      const marks = containerRef.current?.querySelectorAll<HTMLElement>(
        `mark[data-highlight-ids~="${CSS.escape(highlightId)}"]`,
      );
      if (marks?.length) revealHighlight(Array.from(marks));
    }
    jumpToTarget();
    window.addEventListener("hashchange", jumpToTarget);
    return () => window.removeEventListener("hashchange", jumpToTarget);
  }, []);

  // The saving-highlight rects applied on release are what make a
  // just-created highlight appear instantly. They have to survive past the
  // server-action write and stay up until the refetched payload actually
  // commits the real <mark>-rendered content — otherwise there's a visible gap
  // (text briefly reverts to unhighlighted) while that round trip is in
  // flight, which is much more noticeable on a slow deploy than it is
  // locally.
  useEffect(() => {
    if (!pending && awaitingCreateRefreshRef.current) {
      setSavingRects(null);
      awaitingCreateRefreshRef.current = false;
    }
  }, [pending]);

  function handlePointerUp(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const container = containerRef.current;
    const sel = window.getSelection();

    // A plain tap (no drag) leaves the selection collapsed. If it landed on
    // an existing highlight, show its popover. This uses pointerup rather
    // than a click handler for the same reason as everything else here:
    // tapping selectable text on iOS Safari doesn't reliably synthesize a
    // click on the first tap (confirmed on-device — it took a second tap
    // every time), while pointerup does.
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      const mark = (e.target as HTMLElement).closest("mark[data-highlight-id]");
      if (!mark) return;
      const id = mark.getAttribute("data-highlight-id");
      if (!id) return;
      showExisting(id, mark.getBoundingClientRect());
      return;
    }

    if (!container) return;
    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return;

    const startPara = getParagraphEl(range.startContainer);
    if (!startPara) return;

    const directEndPara = getParagraphEl(range.endContainer);
    const endPara = directEndPara ?? lastParagraphEl(container);
    if (!endPara) return;

    const paraStart = Number(startPara.dataset.paraStart);
    const endParaStart = Number(endPara.dataset.paraStart);

    const startPoint = toTextPoint(range.startContainer, range.startOffset);
    if (!startPoint) return;
    const localStart = domPointToParagraphOffset(
      startPara,
      startPoint.node,
      startPoint.offset,
    );

    let localEnd: number;
    if (directEndPara === endPara) {
      const endPoint = toTextPoint(range.endContainer, range.endOffset);
      localEnd = endPoint
        ? domPointToParagraphOffset(endPara, endPoint.node, endPoint.offset)
        : (endPara.textContent?.length ?? 0);
    } else {
      localEnd = endPara.textContent?.length ?? 0;
    }

    const start = paraStart + localStart;
    const end = endParaStart + localEnd;
    if (end <= start) return;

    const rawText = collectRangeText(
      container,
      startPara,
      endPara,
      localStart,
      localEnd,
    );
    const { text, start: trimmedStart, end: trimmedEnd } = trimSelection(
      rawText,
      start,
      end,
    );
    if (!text) return;

    // Saved immediately — no separate draft/confirm step. The saving-rects
    // overlay makes it look done right away; the real <mark> takes over
    // once the refresh below lands.
    const anchor = range.getBoundingClientRect();
    setSavingRects(captureSavingRects(container, range));
    window.getSelection()?.removeAllRanges();

    awaitingCreateRefreshRef.current = true;
    createAndShow({ text, startOffset: trimmedStart, endOffset: trimmedEnd, anchor });
  }

  return (
    <div ref={containerRef} onPointerUp={handlePointerUp} className="relative">
      {savingRects?.map((r, i) => (
        <div
          key={i}
          aria-hidden
          className="absolute rounded-[2px] bg-highlight pointer-events-none"
          style={{ top: r.top, left: r.left, width: r.width, height: r.height, zIndex: -1 }}
        />
      ))}

      {children}

      {overlay}
    </div>
  );
}
