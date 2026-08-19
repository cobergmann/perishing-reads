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
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [note, setNote] = useState("");
  const [debugInfo, setDebugInfo] = useState({
    selectionchange: 0,
    touchstart: 0,
    touchmove: 0,
    touchend: 0,
    lastCaretText: "(none yet)",
  });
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

  // Clicking anywhere outside the drawer terminates the pending
  // highlight/note action. A drag that produces a new text selection is
  // left alone so it can replace the current one via the selectionchange
  // effect below instead.
  useEffect(() => {
    if (!selection) return;
    function handleDocPointerUp(e: PointerEvent) {
      if (drawerRef.current?.contains(e.target as Node)) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) return;
      close();
    }
    document.addEventListener("pointerup", handleDocPointerUp);
    return () => document.removeEventListener("pointerup", handleDocPointerUp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  // iOS Safari's long-press-and-drag text selection is handled entirely
  // inside WebKit's UI layer once it recognizes the gesture — confirmed on
  // a real iPhone, no pointerup/touchend/mouseup ever reaches page JS while
  // the native selection handles are being dragged, so there is no
  // "selection finished" input event to hook for touch. selectionchange is
  // the one DOM event WebKit fires no matter how the selection changed
  // (mouse drag, touch drag, keyboard, double-tap word-select), so it's the
  // only reliable cross-input signal here. It fires continuously while a
  // selection is being extended, hence the debounce — only the settled
  // result should open/update the drawer.
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    function trySelectNew() {
      const container = containerRef.current;
      const sel = window.getSelection();
      if (!container || !sel || sel.isCollapsed || sel.rangeCount === 0) return;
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

    function onSelectionChange() {
      setDebugInfo((d) => ({ ...d, selectionchange: d.selectionchange + 1 }));
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(trySelectNew, 200);
    }

    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, []);

  // TEMPORARY diagnostic — native selection is left enabled here (matching
  // Substack, which does not disable it either) so this measures the exact
  // same conditions: does anything reach page JS during/after a real
  // native drag-select. Remove once we have an answer.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    function describePoint(x: number, y: number): string {
      const caretDoc = document as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
        caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      };
      if (caretDoc.caretRangeFromPoint) {
        const range = caretDoc.caretRangeFromPoint(x, y);
        if (!range) return "caretRangeFromPoint -> null";
        const node = range.startContainer;
        const text = (node.textContent ?? "").slice(
          Math.max(0, range.startOffset - 10),
          range.startOffset + 10,
        );
        return `caretRangeFromPoint -> "${text}"`;
      }
      if (caretDoc.caretPositionFromPoint) {
        const pos = caretDoc.caretPositionFromPoint(x, y);
        if (!pos) return "caretPositionFromPoint -> null";
        const text = (pos.offsetNode.textContent ?? "").slice(
          Math.max(0, pos.offset - 10),
          pos.offset + 10,
        );
        return `caretPositionFromPoint -> "${text}"`;
      }
      return "neither API available";
    }

    function onTouchStart(e: TouchEvent) {
      const t = e.touches[0];
      setDebugInfo((d) => ({
        ...d,
        touchstart: d.touchstart + 1,
        lastCaretText: t ? describePoint(t.clientX, t.clientY) : d.lastCaretText,
      }));
    }
    function onTouchMove(e: TouchEvent) {
      const t = e.touches[0];
      setDebugInfo((d) => ({
        ...d,
        touchmove: d.touchmove + 1,
        lastCaretText: t ? describePoint(t.clientX, t.clientY) : d.lastCaretText,
      }));
    }
    function onTouchEnd() {
      setDebugInfo((d) => ({ ...d, touchend: d.touchend + 1 }));
    }

    container.addEventListener("touchstart", onTouchStart, { passive: true });
    container.addEventListener("touchmove", onTouchMove, { passive: true });
    container.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      container.removeEventListener("touchstart", onTouchStart);
      container.removeEventListener("touchmove", onTouchMove);
      container.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  function handleClick(e: React.MouseEvent) {
    const mark = (e.target as HTMLElement).closest("mark[data-highlight-id]");
    if (!mark) return;
    const id = mark.getAttribute("data-highlight-id");
    if (!id) return;
    const info = highlightsById[id];
    if (!info) return;
    setNote(info.note ?? "");
    setSelection({ mode: "edit", id, text: info.text });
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
    <div ref={containerRef} onClick={handleClick}>
      <div
        style={{
          position: "fixed",
          bottom: "5rem",
          left: "0.75rem",
          right: "0.75rem",
          zIndex: 60,
          background: "red",
          color: "white",
          padding: "0.5rem",
          fontSize: "0.7rem",
          fontFamily: "monospace",
          lineHeight: 1.4,
          wordBreak: "break-word",
        }}
      >
        sc:{debugInfo.selectionchange} start:{debugInfo.touchstart} move:
        {debugInfo.touchmove} end:{debugInfo.touchend}
        <br />
        {debugInfo.lastCaretText}
      </div>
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
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onFocus={commitPendingHighlight}
              placeholder="Add a note (optional)…"
              rows={2}
              className="w-full border border-border-strong bg-transparent px-3 py-2 text-sm focus:outline-none focus:border-foreground"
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
