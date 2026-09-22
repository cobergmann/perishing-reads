"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import {
  extractPdfPageTexts,
  loadPdfJs,
  openPdfFromUrl,
} from "@/lib/pdf-client";
import {
  assemblePage,
  joinPages,
  pageStartOffsets,
  type TextPiece,
} from "@/lib/pdf-text";
import { revealHighlight, targetHighlightId } from "@/lib/highlight-anchor";
import {
  buildPageTextMap,
  offsetAtPoint,
  rectsForOffsets,
  type PageTextMap,
} from "./pdf-selection";
import {
  useHighlightPopover,
  type HighlightInfo,
} from "./use-highlight-popover";
import { Banner } from "@/app/components/ui";

// Pages are rasterised at this multiple of CSS pixels so text stays sharp on
// HiDPI screens. Capped at 2 because the canvas backing store grows with the
// square of this number — an A4 page at 2x is already ~12MB.
function outputScale() {
  return Math.min(window.devicePixelRatio || 1, 2);
}

// How far outside the viewport a page starts rendering, and how far out it
// gets thrown away again. Rendering every page up front would be simpler,
// but at ~12MB of canvas per page even a 30-page paper would allocate
// hundreds of megabytes and a book-length PDF would take the tab down.
const RENDER_MARGIN = "1200px";
const KEEP_RENDERED_PX = 4000;

// Anything the reader does themselves calls off a pending jump.
const ABANDON_JUMP_EVENTS = ["wheel", "touchstart", "keydown"] as const;

export type PdfHighlight = {
  id: string;
  startOffset: number;
  endOffset: number;
  /** Whether a note is attached — the boxes get a rule under them if so. */
  hasNote?: boolean;
};

type PageSlot = {
  el: HTMLDivElement;
  cssScale: number;
  rendered: boolean;
  rendering: boolean;
  textMap: PageTextMap | null;
  highlightLayer: HTMLDivElement | null;
};

// pdf.js ends each typeset line with a <br> so that a plain browser copy
// keeps the line breaks. This app doesn't want those breaks — a quote should
// read as prose, not as someone else's column width — and the <br>s are
// actively harmful in the DOM: they're absolutely positioned like the text
// spans but never given a left/top, so every one of them sits at the page's
// left edge, where it adds a line-tall box to any selection crossing it.
// That painted a stack of stray marks down the left margin.
//
// The line break is recorded on the preceding span instead, which is what
// the text assembly reads, and the <br> itself is removed.
function markLineEnds(textLayerEl: HTMLElement) {
  for (const br of Array.from(textLayerEl.querySelectorAll("br"))) {
    const line = br.previousElementSibling;
    if (line instanceof HTMLElement) line.dataset.eol = "";
    br.remove();
  }
}

// Rebuilds a selection as prose, using the same assembly as the stored text.
// Without this the browser serialises the text layer itself, which hands the
// clipboard one <span> per typeset line — complete with inline
// `left`/`top`/`transform` styles — so a pasted paragraph arrives
// hard-wrapped mid-sentence.
function selectionAsProse(range: Range): string {
  const fragment = range.cloneContents();
  const pieces: TextPiece[] = Array.from(fragment.querySelectorAll("span")).map(
    (span) => ({
      text: span.textContent ?? "",
      endsLine: span.hasAttribute("data-eol"),
    }),
  );
  return assemblePage(pieces).text;
}

function pageNumberOf(node: Node): number | null {
  const element =
    node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  const pageEl = element?.closest<HTMLElement>(".pdf-page");
  const value = pageEl?.dataset.pageNumber;
  return value ? Number(value) : null;
}

// A highlight painted before the server has confirmed it, so releasing a
// selection looks instant instead of blinking empty until the refresh lands.
const PENDING_ID = "pending";

// The boxes drawn for one highlight on one page. An id comes from the
// database, so it goes through CSS.escape before being put in a selector.
function marksIn(
  layer: HTMLElement | null | undefined,
  highlightId: string,
): HTMLElement[] {
  const found = layer?.querySelectorAll<HTMLElement>(
    `[data-highlight-id="${CSS.escape(highlightId)}"]`,
  );
  return found ? Array.from(found) : [];
}

export function PdfReader({
  itemId,
  userId,
  fileUrl,
  contentLength,
  highlights,
  highlightsById,
  onChanged,
}: {
  itemId: string;
  userId: string;
  fileUrl: string;
  contentLength: number;
  highlights: PdfHighlight[];
  highlightsById: Record<string, HighlightInfo>;
  onChanged: () => void;
}) {
  // The signed URL is minted per request, so a second fetch produces a
  // different string for the same file. Left as an effect dependency, any
  // re-fetch would tear the whole document down and re-rasterise it. PdfLoader
  // above now asks for it once per item, so that should not happen — but the
  // document behind the URL is immutable, so holding the first one is free
  // insurance against it ever happening again.
  const [documentUrl] = useState(fileUrl);

  const containerRef = useRef<HTMLDivElement>(null);
  const slotsRef = useRef(new Map<number, PageSlot>());
  const pageStartsRef = useRef<number[] | null>(null);
  const fullTextRef = useRef<string>("");
  // Read by paintPage, which has to stay stable across renders so the render
  // effect isn't torn down every time the highlight list changes. Kept in
  // step by the effect below rather than during render.
  const highlightsRef = useRef(highlights);
  const pendingHighlightRef = useRef<PdfHighlight | null>(null);
  // The highlight the URL asked for, until it has been put on screen. A PDF
  // has no anchor for the browser to scroll to — the pages are canvases and
  // the highlights are boxes drawn over them, neither of which exists until
  // the page in question has been rasterised — so the jump is done by hand
  // once the geometry is there.
  const jumpTargetRef = useRef<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  // Highlighting stays off until the page texts have been re-derived and
  // agree with what was stored. Painting against offsets that don't line up
  // would put highlights on the wrong words, which is worse than not
  // offering the feature.
  const [textReady, setTextReady] = useState(false);
  const [textMismatch, setTextMismatch] = useState(false);

  // Takes a highlight off the page straight away rather than waiting for the
  // server round trip and refresh to confirm it.
  const unpaint = useCallback((highlightId: string) => {
    for (const slot of slotsRef.current.values()) {
      for (const mark of marksIn(slot.highlightLayer, highlightId)) mark.remove();
    }
  }, []);

  const { createAndShow, showExisting, overlay } = useHighlightPopover({
    itemId,
    userId,
    highlightsById,
    onChanged,
    onUndo: () => {
      pendingHighlightRef.current = null;
      unpaint(PENDING_ID);
    },
    onDeleteExisting: unpaint,
  });

  // Paints every highlight that overlaps one page. Called after the page
  // renders and again whenever the highlight list changes.
  const paintPage = useCallback((pageNum: number) => {
    const slot = slotsRef.current.get(pageNum);
    const pageStarts = pageStartsRef.current;
    if (!slot?.textMap || !slot.highlightLayer || !pageStarts) return;

    const pageStart = pageStarts[pageNum - 1];
    const pageEnd = pageStart + slot.textMap.text.length;
    slot.highlightLayer.replaceChildren();

    const pending = pendingHighlightRef.current;
    const toPaint = pending
      ? [...highlightsRef.current, pending]
      : highlightsRef.current;

    for (const highlight of toPaint) {
      if (highlight.endOffset <= pageStart || highlight.startOffset >= pageEnd) {
        continue;
      }
      const from = Math.max(highlight.startOffset - pageStart, 0);
      const to = Math.min(highlight.endOffset - pageStart, slot.textMap.text.length);

      for (const rect of rectsForOffsets(slot.textMap, slot.el, from, to)) {
        const mark = document.createElement("div");
        mark.className = "pdf-highlight";
        mark.dataset.highlightId = highlight.id;
        if (highlight.hasNote) mark.dataset.hasNote = "";
        mark.style.top = `${rect.top}px`;
        mark.style.left = `${rect.left}px`;
        mark.style.width = `${rect.width}px`;
        mark.style.height = `${rect.height}px`;
        slot.highlightLayer.appendChild(mark);
      }
    }

    // This page may be the one carrying the highlight the URL asked for, in
    // which case its boxes have just come into existence and the reader can
    // finally be taken to it.
    const jumpTarget = jumpTargetRef.current;
    if (jumpTarget) {
      const marks = marksIn(slot.highlightLayer, jumpTarget);
      if (marks.length > 0) {
        jumpTargetRef.current = null;
        revealHighlight(marks);
      }
    }
  }, []);

  // Which page a highlight starts on, from the running total of page text
  // lengths that offsets are stored against.
  const pageOfOffset = useCallback((offset: number) => {
    const pageStarts = pageStartsRef.current;
    if (!pageStarts) return null;
    for (let i = pageStarts.length - 1; i >= 0; i--) {
      if (pageStarts[i] <= offset) return i + 1;
    }
    return null;
  }, []);

  // Takes the reader to the highlight the URL asked for.
  //
  // If its page is already drawn there are boxes to scroll to and this
  // finishes the job outright — which is what happens when the reader is
  // already in this PDF and comes back to it via a second highlight. If it
  // isn't, the page's placeholder is scrolled to instead: the placeholders
  // are laid out at their true size from the start, so that lands in the
  // right place long before anything has been rasterised, and it puts the
  // page in front of the intersection observer. paintPage then refines the
  // scroll onto the highlight itself once that page's boxes appear.
  const goToTarget = useCallback(() => {
    const jumpTarget = jumpTargetRef.current;
    if (!jumpTarget) return;

    const painted: HTMLElement[] = [];
    for (const slot of slotsRef.current.values()) {
      painted.push(...marksIn(slot.highlightLayer, jumpTarget));
    }
    if (painted.length > 0) {
      jumpTargetRef.current = null;
      revealHighlight(painted);
      return;
    }

    const highlight = highlightsRef.current.find((h) => h.id === jumpTarget);
    if (!highlight) return;
    const pageNum = pageOfOffset(highlight.startOffset);
    if (pageNum === null) return;
    slotsRef.current.get(pageNum)?.el.scrollIntoView({ block: "start" });
  }, [pageOfOffset]);

  // Declared ahead of the render effect so the target is known before the
  // document starts loading. A pending jump is dropped the moment the reader
  // does anything themselves — a page finishing its render half a minute
  // later must not yank them away from wherever they have got to.
  useEffect(() => {
    function readTarget() {
      jumpTargetRef.current = targetHighlightId();
      goToTarget();
    }
    function abandonJump() {
      jumpTargetRef.current = null;
    }
    readTarget();
    window.addEventListener("hashchange", readTarget);
    for (const event of ABANDON_JUMP_EVENTS) {
      window.addEventListener(event, abandonJump, { passive: true });
    }
    return () => {
      window.removeEventListener("hashchange", readTarget);
      for (const event of ABANDON_JUMP_EVENTS) {
        window.removeEventListener(event, abandonJump);
      }
    };
  }, [goToTarget]);

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    let observer: IntersectionObserver | null = null;
    const slots = slotsRef.current;
    slots.clear();

    function reportFailure(e: unknown) {
      if (cancelled) return;
      setError(e instanceof Error ? e.message : "This PDF couldn't be displayed.");
    }

    async function renderPage(pageNum: number) {
      const slot = slots.get(pageNum);
      if (!doc || !slot || slot.rendered || slot.rendering) return;
      slot.rendering = true;

      try {
        const pdfjs = await loadPdfJs();
        const page = await doc.getPage(pageNum);
        if (cancelled) return;

        const viewport = page.getViewport({ scale: slot.cssScale });
        const ratio = outputScale();

        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        slot.el.appendChild(canvas);

        // pdf.js v5 takes the canvas itself; passing canvasContext is the
        // legacy form. Note this render loop is driven by
        // requestAnimationFrame internally, so it pauses (rather than fails)
        // while the tab is in the background.
        await page.render({
          canvas,
          viewport: page.getViewport({ scale: slot.cssScale * ratio }),
        }).promise;
        if (cancelled) return;

        // Between the canvas and the text layer, so highlights sit over the
        // painted glyphs but under the selectable text. DOM order is what
        // stacks them — no z-index needed.
        const highlightLayer = document.createElement("div");
        highlightLayer.className = "pdf-highlight-layer";
        slot.el.appendChild(highlightLayer);
        slot.highlightLayer = highlightLayer;

        // Invisible text positioned exactly over the rendered glyphs — this
        // is what makes a canvas selectable, and what selections are mapped
        // back to stored offsets through.
        const textLayerEl = document.createElement("div");
        textLayerEl.className = "textLayer";
        slot.el.appendChild(textLayerEl);

        const textLayer = new pdfjs.TextLayer({
          textContentSource: await page.getTextContent(),
          container: textLayerEl,
          viewport,
        });
        await textLayer.render();
        markLineEnds(textLayerEl);
        slot.textMap = buildPageTextMap(textLayerEl);

        page.cleanup();
        slot.rendered = true;
        paintPage(pageNum);
      } catch (e) {
        reportFailure(e);
      } finally {
        slot.rendering = false;
      }
    }

    function releasePage(pageNum: number) {
      const slot = slots.get(pageNum);
      if (!slot || !slot.rendered) return;
      // Zeroing the canvas is what actually frees the backing store —
      // dropping the element alone leaves it alive until GC gets round to it.
      slot.el.querySelectorAll("canvas").forEach((c) => {
        c.width = 0;
        c.height = 0;
      });
      slot.el.replaceChildren();
      slot.rendered = false;
      slot.textMap = null;
      slot.highlightLayer = null;
    }

    async function init() {
      const container = containerRef.current;
      if (!container) return;

      try {
        doc = await openPdfFromUrl(documentUrl);
        if (cancelled) return;

        setPageCount(doc.numPages);
        container.replaceChildren();

        // Placeholders are laid out up front at each page's true aspect
        // ratio so the scrollbar is correct before anything is rasterised.
        for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
          const page = await doc.getPage(pageNum);
          if (cancelled) return;

          // The page is laid out at its natural size scaled to the
          // container's width, so a two-column paper keeps its own
          // proportions instead of being reflowed.
          const unscaled = page.getViewport({ scale: 1 });
          const cssScale = container.clientWidth / unscaled.width;
          const viewport = page.getViewport({ scale: cssScale });

          const el = document.createElement("div");
          el.className = "pdf-page relative mx-auto mb-8 shadow-sm";
          el.style.width = `${viewport.width}px`;
          el.style.height = `${viewport.height}px`;
          el.dataset.pageNumber = String(pageNum);
          // TextLayer positions each span as a percentage of the page but
          // sizes its font in unscaled PDF units multiplied by this variable
          // — without it every span renders at 1x and the selectable text
          // sits wildly out of alignment with the glyphs on the canvas.
          el.style.setProperty("--total-scale-factor", `${cssScale}`);
          container.appendChild(el);

          slots.set(pageNum, {
            el,
            cssScale,
            rendered: false,
            rendering: false,
            textMap: null,
            highlightLayer: null,
          });
          page.cleanup();
        }

        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const pageNum = Number(
                (entry.target as HTMLElement).dataset.pageNumber,
              );
              if (entry.isIntersecting) {
                void renderPage(pageNum);
              } else if (
                Math.abs(entry.boundingClientRect.top) > KEEP_RENDERED_PX
              ) {
                releasePage(pageNum);
              }
            }
          },
          { rootMargin: RENDER_MARGIN },
        );
        for (const slot of slots.values()) observer.observe(slot.el);

        // Rendering has already started by this point; the text pass only
        // gates highlighting, so it runs after rather than holding up the
        // first page.
        const pageTexts = await extractPdfPageTexts(doc);
        if (cancelled) return;

        // Both of these have to agree with what was stored at upload time,
        // so they come from the same module that produced it.
        pageStartsRef.current = pageStartOffsets(pageTexts);
        fullTextRef.current = joinPages(pageTexts);

        if (fullTextRef.current.length !== contentLength) {
          // The stored text was produced by a different extraction than the
          // one running now, so offsets from this session wouldn't agree
          // with offsets already saved.
          setTextMismatch(true);
        } else {
          setTextReady(true);
          for (const pageNum of slots.keys()) paintPage(pageNum);
          // Offsets only became page numbers just now, so this is the first
          // moment a jump can be aimed anywhere.
          goToTarget();
        }
      } catch (e) {
        reportFailure(e);
      }
    }

    void init();

    return () => {
      cancelled = true;
      observer?.disconnect();
      for (const pageNum of slots.keys()) releasePage(pageNum);
      void doc?.destroy();
    };
  }, [documentUrl, contentLength, paintPage, goToTarget]);

  // Repaint when the highlight list changes (a save or delete landing as a
  // refetched payload).
  useEffect(() => {
    highlightsRef.current = highlights;
    // The payload that carries a new highlight also retires its stand-in.
    pendingHighlightRef.current = null;
    for (const pageNum of slotsRef.current.keys()) paintPage(pageNum);
  }, [highlights, paintPage]);

  useEffect(() => {
    function handleCopy(event: ClipboardEvent) {
      const container = containerRef.current;
      const selection = window.getSelection();
      if (!container || !selection || selection.isCollapsed) return;

      const range = selection.getRangeAt(0);
      if (!container.contains(range.commonAncestorContainer)) return;

      const prose = selectionAsProse(range);
      if (!prose) return;

      // Plain text only, deliberately: the default HTML flavour of a text
      // layer selection is a pile of absolutely positioned spans, which any
      // rich text target then renders as broken lines.
      event.clipboardData?.setData("text/plain", prose);
      event.preventDefault();
    }

    document.addEventListener("copy", handleCopy);
    return () => document.removeEventListener("copy", handleCopy);
  }, []);

  // The painted rectangles don't take pointer events — they'd swallow
  // selections — so a tap is matched against their geometry instead of being
  // dispatched to them.
  function highlightAt(x: number, y: number): { id: string; rect: DOMRect } | null {
    for (const slot of slotsRef.current.values()) {
      const marks = slot.highlightLayer?.querySelectorAll<HTMLElement>(
        "[data-highlight-id]",
      );
      for (const mark of marks ?? []) {
        const id = mark.dataset.highlightId;
        if (!id || id === PENDING_ID) continue;
        const rect = mark.getBoundingClientRect();
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          return { id, rect };
        }
      }
    }
    return null;
  }

  // A highlight is saved the moment a selection is released, matching the
  // article reader — there's no draft state to confirm.
  function handlePointerUp(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!textReady) return;

    const selection = window.getSelection();
    const container = containerRef.current;
    if (!container) return;

    // A plain tap (no drag) leaves the selection collapsed. If it landed on
    // an existing highlight, show its popover — pointerup rather than click
    // for the same reason as the article reader: tapping selectable text on
    // iOS Safari doesn't reliably synthesize a click on the first tap.
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      const hit = highlightAt(e.clientX, e.clientY);
      if (hit) showExisting(hit.id, hit.rect);
      return;
    }

    const range = selection.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return;

    const offsets = offsetsForRange(range);
    if (!offsets) return;

    const { startOffset, endOffset } = offsets;
    const text = fullTextRef.current.slice(startOffset, endOffset).trim();
    if (!text) return;

    const anchor = range.getBoundingClientRect();

    // Paint it before the round trip, then clear the browser's own selection:
    // without a stand-in the passage would flash back to unhighlighted until
    // the refresh lands.
    pendingHighlightRef.current = { id: PENDING_ID, startOffset, endOffset };
    for (const pageNum of slotsRef.current.keys()) paintPage(pageNum);
    selection.removeAllRanges();

    createAndShow({ text, startOffset, endOffset, anchor });
  }

  function offsetsForRange(range: Range) {
    const pageStarts = pageStartsRef.current;
    if (!pageStarts) return null;

    const startPage = pageNumberOf(range.startContainer);
    const endPage = pageNumberOf(range.endContainer);
    if (!startPage) return null;

    const startMap = slotsRef.current.get(startPage)?.textMap;
    if (!startMap) return null;

    const localStart = offsetAtPoint(startMap, range.startContainer, range.startOffset);
    if (localStart === null) return null;
    const startOffset = pageStarts[startPage - 1] + localStart;

    // A selection dragged past the end of a page ends on a later page, or on
    // no page at all if it ran into the gap between them.
    const resolvedEndPage = endPage ?? startPage;
    const endMap = slotsRef.current.get(resolvedEndPage)?.textMap;
    if (!endMap) return null;

    const localEnd =
      offsetAtPoint(endMap, range.endContainer, range.endOffset) ?? endMap.text.length;
    const endOffset = pageStarts[resolvedEndPage - 1] + localEnd;

    if (endOffset <= startOffset) return null;
    return { startOffset, endOffset };
  }

  return (
    <div>
      {error && <Banner className="mb-4">{error}</Banner>}
      {!error && pageCount === null && (
        <p className="mb-4 text-sm text-muted">Loading PDF…</p>
      )}
      {textMismatch && (
        <Banner tone="muted" className="mb-4">
          This PDF&rsquo;s text doesn&rsquo;t match what was stored when it was
          added, so highlighting is unavailable for it. Re-adding the file will
          fix it.
        </Banner>
      )}
      <div ref={containerRef} onPointerUp={handlePointerUp} />
      {overlay}
    </div>
  );
}
