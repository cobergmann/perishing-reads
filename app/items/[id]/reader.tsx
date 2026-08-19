"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { createHighlight, updateHighlightNote, deleteHighlight } from "./actions";

type HighlightInfo = { text: string; note: string | null };

// A highlight is saved the instant a selection is released (see
// handlePointerUp), so there's no "unsaved draft" state to track here — just
// which small toolbar is showing and, for a fresh highlight, whether its id
// has come back from the server yet (Undo/Note need it).
type PopoverState =
  | { kind: "new"; highlightId: string | null; text: string; anchor: DOMRect }
  | { kind: "existing"; highlightId: string; text: string; anchor: DOMRect };

type NoteTarget = { highlightId: string; text: string };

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
// Range. The saving highlight has to survive until router.refresh() swaps
// in the real <mark>, and that refresh restructures the paragraph's DOM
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

const POPOVER_GAP = 8;

// Centers the popover under (or, if there isn't room below, above) the
// anchor rect, clamped so it never runs off the viewport edges. Runs after
// the popover has rendered once, since its width depends on its content
// ("Undo · Note" vs "Note · Delete").
function positionPopover(el: HTMLElement, anchor: DOMRect) {
  const rect = el.getBoundingClientRect();
  const left = Math.min(
    Math.max(anchor.left + anchor.width / 2 - rect.width / 2, POPOVER_GAP),
    window.innerWidth - rect.width - POPOVER_GAP,
  );
  const top =
    anchor.top - rect.height - POPOVER_GAP > POPOVER_GAP
      ? anchor.top - rect.height - POPOVER_GAP
      : anchor.bottom + POPOVER_GAP;
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

export function Reader({
  itemId,
  highlightsById,
  children,
}: {
  itemId: string;
  highlightsById: Record<string, HighlightInfo>;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const awaitingCreateRefreshRef = useRef(false);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [savingRects, setSavingRects] = useState<SavingRect[] | null>(null);
  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // The saving-highlight rects applied on release are what make a
  // just-created highlight appear instantly. They have to survive past the
  // server-action write and stay up until router.refresh() actually commits
  // the real <mark>-rendered content — otherwise there's a visible gap (text
  // briefly reverts to unhighlighted) while the refresh round trip is in
  // flight, which is much more noticeable on a slow deploy than it is
  // locally.
  useEffect(() => {
    if (!pending && awaitingCreateRefreshRef.current) {
      setSavingRects(null);
      awaitingCreateRefreshRef.current = false;
    }
  }, [pending]);

  // A new highlight is saved (and its native selection cleared) the instant
  // the selection is released — there's no lingering browser selection for
  // iOS to be mid-way through dismissing, so a plain "was the pointerdown
  // outside the popover" check is reliable here, unlike the drawer this
  // replaced (see git history if curious).
  useEffect(() => {
    if (!popover) return;
    function handlePointerDownOutside(e: PointerEvent) {
      if (popoverRef.current?.contains(e.target as Node)) return;
      setPopover(null);
    }
    document.addEventListener("pointerdown", handlePointerDownOutside);
    return () => document.removeEventListener("pointerdown", handlePointerDownOutside);
  }, [popover]);

  // The popover is anchored to a screen position captured once, not to the
  // text itself — scrolling leaves it floating over content it no longer
  // points at. A few px of tolerance absorbs iOS's momentum/rubber-band
  // jitter without swallowing an intentional scroll.
  useEffect(() => {
    if (!popover) return;
    const startScrollY = window.scrollY;
    function handleScroll() {
      if (Math.abs(window.scrollY - startScrollY) > 4) {
        setPopover(null);
      }
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [popover]);

  useLayoutEffect(() => {
    if (!popover || !popoverRef.current) return;
    positionPopover(popoverRef.current, popover.anchor);
  }, [popover]);

  // <dialog> is driven imperatively (showModal/close) rather than via the
  // `open` attribute, per the element's own contract.
  useEffect(() => {
    if (noteTarget) {
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [noteTarget]);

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
      const info = highlightsById[id];
      if (!info) return;
      setPopover({
        kind: "existing",
        highlightId: id,
        text: info.text,
        anchor: mark.getBoundingClientRect(),
      });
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

    setPopover({ kind: "new", highlightId: null, text, anchor });
    awaitingCreateRefreshRef.current = true;
    startTransition(async () => {
      try {
        const created = await createHighlight({
          itemId,
          text,
          startOffset: trimmedStart,
          endOffset: trimmedEnd,
          note: null,
        });
        setPopover((p) =>
          p && p.kind === "new" && p.text === text ? { ...p, highlightId: created.id } : p,
        );
      } finally {
        router.refresh();
      }
    });
  }

  function handleUndo() {
    if (popover?.kind !== "new" || !popover.highlightId) return;
    const highlightId = popover.highlightId;
    setSavingRects(null);
    awaitingCreateRefreshRef.current = false;
    setPopover(null);
    startTransition(async () => {
      try {
        await deleteHighlight({ highlightId });
      } finally {
        router.refresh();
      }
    });
  }

  function handleDeleteExisting() {
    if (popover?.kind !== "existing") return;
    const highlightId = popover.highlightId;

    // Make the <mark> look unhighlighted immediately instead of waiting for
    // the server round trip + refresh to confirm the deletion — the refresh
    // still runs below to bring in the real (mark-free) content. This only
    // restyles the node rather than removing it from the tree: the marks
    // are owned by React (rendered server-side into `children`), so ripping
    // one out with replaceWith/removeChild here would desync the DOM from
    // React's fiber tree and crash on the next reconciliation.
    const marks = containerRef.current?.querySelectorAll<HTMLElement>(
      `mark[data-highlight-id="${CSS.escape(highlightId)}"]`,
    );
    marks?.forEach((mark) => {
      mark.style.background = "transparent";
      mark.style.cursor = "default";
      mark.removeAttribute("data-highlight-id");
    });

    setPopover(null);
    startTransition(async () => {
      try {
        await deleteHighlight({ highlightId });
      } finally {
        router.refresh();
      }
    });
  }

  function openNoteDialog() {
    if (!popover || (popover.kind === "new" && !popover.highlightId)) return;
    const highlightId = popover.kind === "new" ? popover.highlightId! : popover.highlightId;
    const currentNote =
      popover.kind === "existing" ? (highlightsById[popover.highlightId]?.note ?? "") : "";
    setNoteDraft(currentNote);
    setNoteTarget({ highlightId, text: popover.text });
    setPopover(null);
  }

  function handleSaveNoteDialog() {
    if (!noteTarget) return;
    const highlightId = noteTarget.highlightId;
    startTransition(async () => {
      await updateHighlightNote({ highlightId, note: noteDraft.trim() || null });
      setNoteTarget(null);
      router.refresh();
    });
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

      {popover && (
        <div
          ref={popoverRef}
          className="fixed z-50 flex overflow-hidden rounded-md border border-border-strong bg-background shadow-lg"
        >
          {popover.kind === "new" ? (
            <>
              <button
                onClick={handleUndo}
                disabled={!popover.highlightId || pending}
                className="px-4 py-2 text-sm disabled:opacity-50"
              >
                Undo
              </button>
              <div className="w-px bg-border-strong" />
              <button
                onClick={openNoteDialog}
                disabled={!popover.highlightId}
                className="px-4 py-2 text-sm disabled:opacity-50"
              >
                Note
              </button>
            </>
          ) : (
            <>
              <button onClick={openNoteDialog} className="px-4 py-2 text-sm">
                Note
              </button>
              <div className="w-px bg-border-strong" />
              <button
                onClick={handleDeleteExisting}
                disabled={pending}
                className="px-4 py-2 text-sm text-red-700 disabled:opacity-50"
              >
                Delete
              </button>
            </>
          )}
        </div>
      )}

      {/* Centered rather than edge-pinned: iOS's own focus-scroll-into-view
          keeps a centered dialog's focused field visible above the keyboard
          without fighting it, unlike an edge-fixed element (see git history —
          a bottom-pinned drawer here previously fought iOS's own caret
          tracking badly enough to desync typed input from the visible
          field). */}
      <dialog
        ref={dialogRef}
        onClose={() => setNoteTarget(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current?.close();
        }}
        className="m-auto w-[min(90vw,28rem)] rounded-lg border border-border-strong bg-background p-6 shadow-xl backdrop:bg-black/40"
      >
        {noteTarget && (
          <div className="space-y-3">
            <p className="font-reading text-sm italic text-muted line-clamp-2">
              &ldquo;{noteTarget.text}&rdquo;
            </p>
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Add a note…"
              rows={4}
              autoFocus
              // text-base (16px), not text-sm: iOS Safari auto-zooms the
              // page on focus for any input under 16px and doesn't zoom
              // back out on its own (confirmed on-device).
              className="w-full border border-border-strong bg-transparent px-3 py-2 text-base focus:outline-none focus:border-foreground"
            />
            <div className="flex gap-3">
              <button
                onClick={handleSaveNoteDialog}
                disabled={pending}
                className="border border-foreground bg-foreground px-4 py-1.5 text-sm text-background disabled:opacity-50"
              >
                {pending ? "Saving…" : "Save note"}
              </button>
              <button
                onClick={() => dialogRef.current?.close()}
                className="border border-border-strong px-4 py-1.5 text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
