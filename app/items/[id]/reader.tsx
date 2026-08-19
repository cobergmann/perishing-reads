"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createHighlight, updateHighlightNote, deleteHighlight } from "./actions";

type HighlightInfo = { text: string; note: string | null };

type SelectionState =
  | { mode: "new"; text: string; startOffset: number; endOffset: number }
  | { mode: "edit"; id: string; text: string };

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

// "pending" (drafting, not yet saved — --highlight-bg-active) and "saving"
// (Save clicked, awaiting server confirmation — --highlight-bg, matching a
// finished mark.highlight exactly) are two different CSS custom highlights
// so the color used during the network wait never has to shift once the
// real <mark> lands.
const PENDING_HIGHLIGHT = "pending-highlight";
const SAVING_HIGHLIGHT = "saving-highlight";

function setCustomHighlight(name: string, range: Range) {
  if (typeof CSS === "undefined" || !CSS.highlights) return;
  CSS.highlights.set(name, new Highlight(range));
}

function clearCustomHighlight(name: string) {
  if (typeof CSS === "undefined" || !CSS.highlights) return;
  CSS.highlights.delete(name);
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
  const drawerRef = useRef<HTMLDivElement>(null);
  const pendingRangeRef = useRef<Range | null>(null);
  const awaitingCreateRefreshRef = useRef(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const lastPointerDownTargetRef = useRef<Node | null>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // The saving-highlight applied in handleSaveNew is what makes a
  // just-saved highlight appear instantly. It has to survive past the
  // server-action write and stay up until router.refresh() actually
  // commits the real <mark>-rendered content — otherwise there's a visible
  // gap (text briefly reverts to unhighlighted) while the refresh round
  // trip is in flight, which is much more noticeable on a slow deploy than
  // it is locally.
  useEffect(() => {
    if (!pending && awaitingCreateRefreshRef.current) {
      clearCustomHighlight(SAVING_HIGHLIGHT);
      pendingRangeRef.current = null;
      awaitingCreateRefreshRef.current = false;
    }
  }, [pending]);

  // iOS Safari anchors `position: fixed` to the layout viewport, not the
  // visual one, so it doesn't reliably track the on-screen keyboard: the
  // drawer can render behind the keyboard, or get stuck wherever it last
  // happened to reconcile after a scroll (confirmed on-device — this is the
  // same class of viewport quirk progress-tracker.tsx works around for the
  // scroll percentage). Pinning the drawer's `bottom` offset to
  // window.visualViewport directly keeps it glued above the keyboard
  // regardless of scroll position or address-bar collapse.
  useEffect(() => {
    if (!selection) return;
    const vv = window.visualViewport;
    if (!vv) return;

    function updateInset() {
      const inset = Math.max(0, window.innerHeight - vv!.height - vv!.offsetTop);
      drawerRef.current?.style.setProperty("bottom", `${inset}px`);
    }

    updateInset();
    vv.addEventListener("resize", updateInset);
    vv.addEventListener("scroll", updateInset);
    return () => {
      vv.removeEventListener("resize", updateInset);
      vv.removeEventListener("scroll", updateInset);
    };
  }, [selection]);

  // Tracks where the most recent touch/click began, independent of
  // whether its pointerup ever reaches JS (see below) — pointerdown is the
  // first event of any gesture, before iOS has decided whether to absorb
  // the rest of it, so it is the one reliable source for "was this
  // interaction inside the drawer".
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      lastPointerDownTargetRef.current = e.target as Node;
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  // Tapping outside the drawer to dismiss the pending highlight/note action
  // never dispatches a pointerup on real iOS: confirmed on-device that the
  // first tap after a selection is fully absorbed by iOS dismissing its own
  // selection UI (handles, callout), identically to how it absorbs events
  // during the original drag-select gesture — no DOM pointerup event exists
  // to listen for. selectionchange is the one signal that still fires,
  // since it reports the browser's own state change rather than replaying
  // an input event. Two things must NOT be treated as a dismiss even though
  // they also collapse the selection: committing the pending highlight by
  // focusing the note field, and tapping a button inside the drawer itself
  // (whose own onClick already manages `selection` — closing here first
  // would null it out before that onClick runs, e.g. silently breaking
  // Save).
  useEffect(() => {
    if (!selection) return;
    function handleSelectionChange() {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) return;
      if (document.activeElement === noteRef.current) return;
      if (drawerRef.current?.contains(lastPointerDownTargetRef.current)) return;
      close();
    }
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => document.removeEventListener("selectionchange", handleSelectionChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  function handlePointerUp(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const container = containerRef.current;
    const sel = window.getSelection();

    // A plain tap (no drag) leaves the selection collapsed. If it landed on
    // an existing highlight, open it for editing. This uses pointerup
    // rather than a click handler for the same reason as everything else
    // here: tapping selectable text on iOS Safari doesn't reliably
    // synthesize a click on the first tap (confirmed on-device — it took a
    // second tap every time), while pointerup does.
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      const mark = (e.target as HTMLElement).closest("mark[data-highlight-id]");
      if (!mark) return;
      const id = mark.getAttribute("data-highlight-id");
      if (!id) return;
      const info = highlightsById[id];
      if (!info) return;
      setNote(info.note ?? "");
      setSelection({ mode: "edit", id, text: info.text });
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

    // The selection is left as the browser's native highlight for now — it
    // only becomes a persistent (custom) highlight once the user commits by
    // focusing the note field or saving, so an unsaved selection doesn't
    // look indistinguishable from an already-saved highlight.
    clearCustomHighlight(PENDING_HIGHLIGHT);
    pendingRangeRef.current = range.cloneRange();

    setNote("");
    setSelection({
      mode: "new",
      text,
      startOffset: trimmedStart,
      endOffset: trimmedEnd,
    });
  }

  function close() {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    clearCustomHighlight(PENDING_HIGHLIGHT);
    pendingRangeRef.current = null;
  }

  function commitPendingHighlight() {
    if (!pendingRangeRef.current) return;
    setCustomHighlight(PENDING_HIGHLIGHT, pendingRangeRef.current);
    window.getSelection()?.removeAllRanges();
  }

  function handleSaveNew() {
    if (selection?.mode !== "new" || !pendingRangeRef.current) return;
    // Switch straight to the saving-highlight (same color as a finished
    // mark.highlight) rather than the pending-highlight's drafting shade —
    // once Save is clicked the highlight should already look "done".
    clearCustomHighlight(PENDING_HIGHLIGHT);
    setCustomHighlight(SAVING_HIGHLIGHT, pendingRangeRef.current);
    window.getSelection()?.removeAllRanges();
    awaitingCreateRefreshRef.current = true;
    // Hide the drawer right away but leave the saving highlight and its
    // range alone — they're cleared once the refresh above actually lands.
    setSelection(null);
    startTransition(async () => {
      try {
        await createHighlight({
          itemId,
          text: selection.text,
          startOffset: selection.startOffset,
          endOffset: selection.endOffset,
          note: note.trim() || null,
        });
      } finally {
        router.refresh();
      }
    });
  }

  function handleSaveNote() {
    if (selection?.mode !== "edit") return;
    startTransition(async () => {
      await updateHighlightNote({ highlightId: selection.id, note: note.trim() || null });
      close();
      router.refresh();
    });
  }

  function handleDelete() {
    if (selection?.mode !== "edit") return;
    const highlightId = selection.id;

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

    close();
    startTransition(async () => {
      try {
        await deleteHighlight({ highlightId });
      } finally {
        router.refresh();
      }
    });
  }

  return (
    <div ref={containerRef} onPointerUp={handlePointerUp}>
      {children}

      {selection && (
        <div
          ref={drawerRef}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-border-strong bg-background px-6 py-4 shadow-[0_-4px_16px_rgba(0,0,0,0.15)]"
        >
          <div className="mx-auto max-w-3xl space-y-3">
            <p className="font-reading text-sm italic text-muted line-clamp-2">
              &ldquo;{selection.text}&rdquo;
            </p>
            <textarea
              ref={noteRef}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onFocus={commitPendingHighlight}
              placeholder="Add a note (optional)…"
              rows={2}
              // text-base (16px), not text-sm: iOS Safari auto-zooms the
              // page on focus for any input under 16px and doesn't zoom
              // back out on its own (confirmed on-device).
              className="w-full border border-border-strong bg-transparent px-3 py-2 text-base focus:outline-none focus:border-foreground"
            />
            <div className="flex gap-3">
              {selection.mode === "new" ? (
                <button
                  onClick={handleSaveNew}
                  disabled={pending}
                  className="border border-foreground bg-foreground px-4 py-1.5 text-sm text-background disabled:opacity-50"
                >
                  {pending ? "Saving…" : "Save highlight"}
                </button>
              ) : (
                <>
                  <button
                    onClick={handleSaveNote}
                    disabled={pending}
                    className="border border-foreground bg-foreground px-4 py-1.5 text-sm text-background disabled:opacity-50"
                  >
                    Save note
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={pending}
                    className="border border-border-strong px-4 py-1.5 text-sm text-red-700"
                  >
                    Delete highlight
                  </button>
                </>
              )}
              <button
                onClick={close}
                className="border border-border-strong px-4 py-1.5 text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
