"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import { joinLines, loadPdfJs, openPdfFromUrl } from "@/lib/pdf-client";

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

type PageSlot = {
  el: HTMLDivElement;
  cssScale: number;
  rendered: boolean;
  rendering: boolean;
};

// pdf.js ends each typeset line with a <br> so that a plain browser copy
// keeps the line breaks. This app doesn't want those breaks — a quote should
// read as prose, not as someone else's column width — and the <br>s are
// actively harmful in the DOM: they're absolutely positioned like the text
// spans but never given a left/top, so every one of them sits at the page's
// left edge, where it adds a line-tall box to any selection crossing it.
// That painted a stack of stray marks down the left margin.
//
// The line break is recorded on the preceding span instead, which is all the
// copy handler below needs, and the <br> itself is removed.
function markLineEnds(textLayerEl: HTMLElement) {
  for (const br of Array.from(textLayerEl.querySelectorAll("br"))) {
    const line = br.previousElementSibling;
    if (line instanceof HTMLElement) line.dataset.eol = "";
    br.remove();
  }
}

// Rebuilds a selection as prose, using the same line joining as the stored
// text (lib/pdf-client.ts). Without this the browser serialises the text
// layer itself, which hands the clipboard one <span> per typeset line —
// complete with inline `left`/`top`/`transform` styles — so a pasted
// paragraph arrives hard-wrapped mid-sentence.
function selectionAsProse(range: Range): string {
  const fragment = range.cloneContents();
  const lines: string[] = [];
  let current = "";

  for (const span of Array.from(fragment.querySelectorAll("span"))) {
    current += span.textContent ?? "";
    if (span.hasAttribute("data-eol")) {
      lines.push(current);
      current = "";
    }
  }
  if (current) lines.push(current);

  return joinLines(lines);
}

export function PdfReader({ fileUrl }: { fileUrl: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    let observer: IntersectionObserver | null = null;
    const slots = new Map<number, PageSlot>();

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

        // Invisible text positioned exactly over the rendered glyphs — this
        // is what makes a canvas selectable, and the surface highlighting
        // will attach to.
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

        page.cleanup();
        slot.rendered = true;
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "This PDF couldn't be displayed.",
          );
        }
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
    }

    async function init() {
      const container = containerRef.current;
      if (!container) return;

      try {
        doc = await openPdfFromUrl(fileUrl);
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

          slots.set(pageNum, { el, cssScale, rendered: false, rendering: false });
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
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "This PDF couldn't be displayed.",
          );
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
      observer?.disconnect();
      for (const pageNum of slots.keys()) releasePage(pageNum);
      void doc?.destroy();
    };
  }, [fileUrl]);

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

  return (
    <div>
      {error && (
        <p className="mb-4 border border-border-strong px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {!error && pageCount === null && (
        <p className="mb-4 text-sm text-muted">Loading PDF…</p>
      )}
      <div ref={containerRef} />
    </div>
  );
}
