"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { copyText } from "@/lib/clipboard";
import { scrollRoot } from "@/lib/scroll-root";
import { createHighlight, deleteHighlight, updateHighlightNote } from "./actions";

// The highlight interaction, shared by both readers.
//
// An article and a PDF differ in how a selection becomes offsets and in how a
// highlight is drawn, but not at all in what happens afterwards: the same
// small toolbar, the same note dialog, the same writes. Keeping one copy of
// that here means the iOS-specific handling below only has to be right once.

export type HighlightInfo = { text: string; note: string | null };

// A highlight is saved the instant a selection is released, so there's no
// "unsaved draft" state to track — just which toolbar is showing and, for a
// fresh highlight, whether its id has come back from the server yet (Undo and
// Note both need it).
type PopoverState =
  | { kind: "new"; highlightId: string | null; text: string; anchor: DOMRect }
  | { kind: "existing"; highlightId: string; text: string; anchor: DOMRect };

type NoteTarget = { highlightId: string; text: string };

// Copy is the one action here that reports back in place rather than by
// closing, so the button carries a little state of its own. It records which
// passage it copied, which is what keeps a confirmation from carrying over to
// the next highlight the reader makes.
type CopyResult = { text: string; ok: boolean };

const POPOVER_GAP = 8;

// min-h-11 is the 44px touch target the rest of the app settled on; the
// popover now holds three buttons, so an undersized one is a mistap away
// from deleting a highlight.
const POPOVER_BUTTON =
  "flex min-h-11 items-center justify-center px-4 text-sm disabled:opacity-50";

// Fixed width so swapping the label for its confirmation does not resize the
// popover out from under the reader's finger — the position is set once, in
// pixels, and is not recomputed on a label change.
const COPY_BUTTON = `${POPOVER_BUTTON} min-w-20`;

// Centers the popover under (or, if there isn't room below, above) the
// anchor rect, clamped so it never runs off the viewport edges. Runs after
// the popover has rendered once, since its width depends on its content
// ("Undo · Copy · Note" vs "Copy · Note · Delete").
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

export function useHighlightPopover({
  itemId,
  highlightsById,
  onUndo,
  onDeleteExisting,
}: {
  itemId: string;
  highlightsById: Record<string, HighlightInfo>;
  // Called before the server round trip so each reader can take its own
  // highlight off the screen immediately rather than waiting for a refresh.
  onUndo?: () => void;
  onDeleteExisting?: (highlightId: string) => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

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
    const scroller = scrollRoot();
    if (!scroller) return;
    const startScrollTop = scroller.scrollTop;
    function handleScroll() {
      if (Math.abs((scroller?.scrollTop ?? 0) - startScrollTop) > 4) {
        setPopover(null);
      }
    }
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", handleScroll);
  }, [popover]);

  useLayoutEffect(() => {
    if (!popover || !popoverRef.current) return;
    positionPopover(popoverRef.current, popover.anchor);
  }, [popover]);

  // Copying works off the highlight's own text, not off a browser selection:
  // by the time this toolbar is up, each reader has already cleared the
  // selection that produced it.
  const runCopy = useCallback(async (text: string) => {
    const ok = await copyText(text);
    setCopyResult({ text, ok });
  }, []);

  // Copy is the only action that leaves the toolbar up — a reader may want to
  // follow it with Note, and Undo staying within reach is what makes "copy
  // without keeping the highlight" two taps. So the confirmation has to time
  // out on its own, or the button sits on a stale "Copied" and stops reading
  // as something that can be pressed again.
  useEffect(() => {
    if (!copyResult) return;
    const timer = setTimeout(() => setCopyResult(null), 1600);
    return () => clearTimeout(timer);
  }, [copyResult]);

  // The keyboard route to the same thing. Nothing is being overridden: the
  // selection is gone, so an uncaught Cmd/Ctrl+C here would copy nothing at
  // all.
  useEffect(() => {
    if (!popover) return;
    const text = popover.text;
    function handleCopyShortcut(e: KeyboardEvent) {
      if (e.key !== "c" || e.altKey || !(e.metaKey || e.ctrlKey)) return;
      // A selection that did survive is the reader's actual target — the
      // title and byline sit outside the highlightable paragraphs, so they
      // still select and copy natively. Same for a focused field.
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      const focused = document.activeElement;
      if (
        focused instanceof HTMLInputElement ||
        focused instanceof HTMLTextAreaElement
      ) {
        return;
      }
      e.preventDefault();
      void runCopy(text);
    }
    document.addEventListener("keydown", handleCopyShortcut);
    return () => document.removeEventListener("keydown", handleCopyShortcut);
  }, [popover, runCopy]);

  // <dialog> is driven imperatively (showModal/close) rather than via the
  // `open` attribute, per the element's own contract.
  useEffect(() => {
    if (noteTarget) {
      dialogRef.current?.showModal();
    } else {
      dialogRef.current?.close();
    }
  }, [noteTarget]);

  // Saved immediately — no separate draft/confirm step. Each reader shows the
  // highlight straight away in whatever way suits it; the real one takes over
  // once the refresh lands.
  function createAndShow(highlight: {
    text: string;
    startOffset: number;
    endOffset: number;
    anchor: DOMRect;
  }) {
    const { text, startOffset, endOffset, anchor } = highlight;
    setPopover({ kind: "new", highlightId: null, text, anchor });
    startTransition(async () => {
      try {
        const created = await createHighlight({
          itemId,
          text,
          startOffset,
          endOffset,
          note: null,
        });
        setPopover((p) => {
          if (!p || p.kind !== "new" || p.text !== text) return p;
          // The selection turned out to match a highlight that already
          // exists, so nothing was created — offering Undo here would delete
          // a highlight (and any note on it) the reader made earlier. Show
          // the toolbar for the existing one instead.
          if (created.existing) {
            return { kind: "existing", highlightId: created.id, text, anchor };
          }
          return { ...p, highlightId: created.id };
        });
      } finally {
        router.refresh();
      }
    });
  }

  function showExisting(highlightId: string, anchor: DOMRect) {
    const info = highlightsById[highlightId];
    if (!info) return;
    setPopover({ kind: "existing", highlightId, text: info.text, anchor });
  }

  function handleUndo() {
    if (popover?.kind !== "new" || !popover.highlightId) return;
    const highlightId = popover.highlightId;
    onUndo?.();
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
    onDeleteExisting?.(highlightId);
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
    const highlightId = popover.highlightId!;
    const currentNote =
      popover.kind === "existing"
        ? (highlightsById[popover.highlightId]?.note ?? "")
        : "";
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

  // Matched against the passage on screen rather than reset when the popover
  // changes: the popover object is replaced once more when the created
  // highlight's id arrives, which would otherwise wipe the confirmation
  // mid-round-trip.
  const copyLabel =
    copyResult && copyResult.text === popover?.text
      ? copyResult.ok
        ? "Copied"
        : "Failed"
      : "Copy";

  const overlay = (
    <>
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
                className={POPOVER_BUTTON}
              >
                Undo
              </button>
              <div className="w-px bg-border-strong" />
              <button
                onClick={() => runCopy(popover.text)}
                className={COPY_BUTTON}
              >
                {copyLabel}
              </button>
              <div className="w-px bg-border-strong" />
              <button
                onClick={openNoteDialog}
                disabled={!popover.highlightId}
                className={POPOVER_BUTTON}
              >
                Note
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => runCopy(popover.text)}
                className={COPY_BUTTON}
              >
                {copyLabel}
              </button>
              <div className="w-px bg-border-strong" />
              <button onClick={openNoteDialog} className={POPOVER_BUTTON}>
                Note
              </button>
              <div className="w-px bg-border-strong" />
              <button
                onClick={handleDeleteExisting}
                disabled={pending}
                className={`${POPOVER_BUTTON} text-red-700`}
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
    </>
  );

  return { pending, createAndShow, showExisting, dismiss: () => setPopover(null), overlay };
}
