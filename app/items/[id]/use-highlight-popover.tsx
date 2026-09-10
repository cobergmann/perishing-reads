"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { copyText } from "@/lib/clipboard";
import { newId } from "@/lib/id";
import { scrollRoot } from "@/lib/scroll-root";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD } from "@/app/components/ui";
import {
  createHighlightLocally,
  deleteHighlightLocally,
  updateNoteLocally,
} from "@/lib/local/mutations";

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
  | { kind: "existing"; highlightId: string; text: string; anchor: DOMRect }
  // A write that did not go through. It has to be on screen: the highlight
  // was painted the moment the selection was released, so a silent failure
  // leaves the reader looking at a highlight that is not saved anywhere and
  // no reason to doubt it.
  | { kind: "failed"; message: string; anchor: DOMRect };

type NoteTarget = { highlightId: string; text: string };

// One button on the toolbar. `wide` is the fixed-width Copy button; `danger`
// is Delete.
type PopoverAction = {
  key: string;
  label: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  wide?: boolean;
  danger?: boolean;
};

// Copy is the one action here that reports back in place rather than by
// closing, so the button carries a little state of its own. It records which
// passage it copied, which is what keeps a confirmation from carrying over to
// the next highlight the reader makes.
type CopyResult = { text: string; ok: boolean };

const POPOVER_GAP = 8;

/**
 * The failure, in as much detail as there is.
 *
 * Deliberately not softened into "something went wrong". These writes happen
 * against a browser database that can refuse for reasons a reader can act on
 * — no room left, storage switched off, a private window that never had any —
 * and the name of the error is the only thing that distinguishes them.
 */
function describe(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "QuotaExceededError") return "No room left on this device.";
    return `Couldn't save on this device (${error.name}).`;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Couldn't save on this device.";
}

// min-h-11 is the 44px touch target the rest of the app settled on; the
// popover now holds three buttons, so an undersized one is a mistap away
// from deleting a highlight.
const POPOVER_BUTTON =
  "flex min-h-11 items-center justify-center px-4 text-sm disabled:opacity-50";

// Fixed width so swapping the label for its confirmation does not resize the
// popover out from under the reader's finger — the position is set once, in
// pixels, and is not recomputed on a label change. The wider floor on a
// keyboard device is room for the "(c)" hint, which "Copied" does not carry.
const COPY_BUTTON = `${POPOVER_BUTTON} min-w-20 pointer-fine:min-w-28`;

// The parenthetical after a button's label naming the key that does the same
// thing. Shown only where there is a keyboard to press it on: a coarse
// pointer is a touchscreen, where the hint would be noise pointing at a key
// the reader does not have.
function Hint({ children }: { children: ReactNode }) {
  return (
    <span className="ml-1.5 hidden text-xs text-muted pointer-fine:inline">
      ({children})
    </span>
  );
}

// ⌘ on an Apple keyboard, Ctrl everywhere else. Read at call time rather than
// held in state: every caller sits behind a reader having opened something,
// so this never runs during the server render it could disagree with.
function modifierLabel() {
  if (typeof navigator === "undefined") return "⌘";
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent) ? "⌘" : "Ctrl";
}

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
  userId,
  highlightsById,
  onChanged,
  onUndo,
  onDeleteExisting,
}: {
  itemId: string;
  /** Whose local store the highlight belongs in. */
  userId: string;
  highlightsById: Record<string, HighlightInfo>;
  // Called after every write. The write has already been applied to this
  // device's copy by the time it runs, so what this does is re-read that
  // copy — not refetch from the server, which is exactly what a reader with
  // no connection cannot do. Sending it on is the queue's business.
  onChanged: () => void;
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
  const [noteError, setNoteError] = useState<string | null>(null);
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const [pending, startTransition] = useTransition();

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

  // The toolbar's actions read through a ref so the shortcut listener below
  // binds once per toolbar rather than re-binding on every render. The
  // handlers themselves are declared further down (hoisted), and each one
  // closes over the current popover.
  const actionsRef = useRef({
    undo: () => {},
    deleteExisting: () => {},
    openNote: () => {},
  });
  useEffect(() => {
    actionsRef.current = {
      undo: handleUndo,
      deleteExisting: handleDeleteExisting,
      openNote: openNoteDialog,
    };
  });

  // The keyboard route to the same toolbar, for reading at a desk. Every
  // shortcut here is a bare key — a held modifier means the reader is after
  // something the browser owns, not something on this toolbar.
  //
  // Deliberately scoped to a toolbar being up: that is the only moment there
  // is a highlight for c/n/d/Esc to act on, and bare letter keys have no
  // business firing while someone is only reading.
  useEffect(() => {
    // A failed write's toolbar carries one button and no shortcuts — there is
    // no highlight behind it to copy, note or undo.
    if (!popover || popover.kind === "failed") return;
    const { kind, text } = popover;
    const hasId = popover.highlightId !== null;

    function handleShortcut(e: KeyboardEvent) {
      if (e.altKey) return;

      // A field keeps every key to itself, and a selection that did survive
      // is the reader's actual target — the title and byline sit outside the
      // highlightable paragraphs, so they still select and copy natively.
      const focused = document.activeElement;
      if (
        focused instanceof HTMLInputElement ||
        focused instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;

      if (e.metaKey || e.ctrlKey || e.shiftKey) return;

      // Each shortcut carries the same guard as the button it stands in for,
      // so a key can never reach an action the toolbar is refusing to offer.
      if (e.key === "c") {
        e.preventDefault();
        void runCopy(text);
        return;
      }
      if (e.key === "n") {
        if (!hasId) return;
        e.preventDefault();
        actionsRef.current.openNote();
        return;
      }
      if (e.key === "d") {
        if (!hasId || pending) return;
        e.preventDefault();
        // Undo and Delete are the same write; which one is on the toolbar
        // depends only on whether this highlight was just made.
        if (kind === "existing") actionsRef.current.deleteExisting();
        else actionsRef.current.undo();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        // There is nothing to undo on a highlight made earlier — Esc there
        // just puts the toolbar away, which is what Esc does everywhere else.
        if (kind === "new" && hasId && !pending) actionsRef.current.undo();
        else setPopover(null);
      }
    }
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, [popover, pending, runCopy]);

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
    // Minted here rather than by the server, so this write can be sent again
    // — after a lost reply now, out of a queue later — without landing twice.
    const id = newId();
    setPopover({ kind: "new", highlightId: null, text, anchor });
    startTransition(async () => {
      try {
        const result = await createHighlightLocally(userId, itemId, {
          id,
          itemId,
          text,
          startOffset,
          endOffset,
          note: null,
          createdAt: Date.now(),
        });
        setPopover((p) => {
          if (!p || p.kind !== "new" || p.text !== text) return p;
          // Only a highlight this gesture actually created may be undone.
          // "merged" means the passage was already highlighted, and undoing
          // would delete a highlight (and any note on it) made earlier and
          // deliberately; "replayed" means this same write had already
          // landed. Both show the toolbar for the highlight that is there.
          if (result.outcome === "created") {
            return { ...p, highlightId: result.id };
          }
          if (result.outcome === "id-conflict") return null;
          return { kind: "existing", highlightId: result.id, text, anchor };
        });
      } catch (error) {
        setPopover({ kind: "failed", message: describe(error), anchor });
      } finally {
        onChanged();
      }
    });
  }

  function showExisting(highlightId: string, anchor: DOMRect) {
    const info = highlightsById[highlightId];
    if (!info) return;
    setPopover({ kind: "existing", highlightId, text: info.text, anchor });
  }

  // Undo and Delete are the same write. They differ only in which toolbar
  // offers them and in how the reader takes its own copy off the screen
  // before the round trip — an article restyles a <mark>, a PDF drops the
  // boxes it drew.
  function removeHighlight(highlightId: string, takeOffScreen: () => void) {
    const anchor = popover?.anchor;
    takeOffScreen();
    setPopover(null);
    startTransition(async () => {
      try {
        await deleteHighlightLocally(userId, itemId, highlightId);
      } catch (error) {
        if (anchor) setPopover({ kind: "failed", message: describe(error), anchor });
      } finally {
        onChanged();
      }
    });
  }

  function handleUndo() {
    if (popover?.kind !== "new" || !popover.highlightId) return;
    removeHighlight(popover.highlightId, () => onUndo?.());
  }

  function handleDeleteExisting() {
    if (popover?.kind !== "existing") return;
    const highlightId = popover.highlightId;
    removeHighlight(highlightId, () => onDeleteExisting?.(highlightId));
  }

  function openNoteDialog() {
    if (!popover || popover.kind === "failed") return;
    if (popover.kind === "new" && !popover.highlightId) return;
    const highlightId = popover.highlightId!;
    const currentNote =
      popover.kind === "existing"
        ? (highlightsById[popover.highlightId]?.note ?? "")
        : "";
    setNoteDraft(currentNote);
    setNoteError(null);
    setNoteTarget({ highlightId, text: popover.text });
    setPopover(null);
  }

  function handleSaveNoteDialog() {
    if (!noteTarget) return;
    const highlightId = noteTarget.highlightId;
    startTransition(async () => {
      try {
        await updateNoteLocally(userId, itemId, highlightId, noteDraft.trim() || null);
      } catch (error) {
        setNoteError(describe(error));
        return;
      }
      setNoteTarget(null);
      onChanged();
    });
  }

  // Matched against the passage on screen rather than reset when the popover
  // changes: the popover object is replaced once more when the created
  // highlight's id arrives, which would otherwise wipe the confirmation
  // mid-round-trip.
  const shownText = popover && popover.kind !== "failed" ? popover.text : null;
  const copied = copyResult && copyResult.text === shownText;
  const copyLabel = copied ? (
    copyResult.ok ? (
      "Copied"
    ) : (
      "Failed"
    )
  ) : (
    <>
      Copy<Hint>c</Hint>
    </>
  );

  // Undo · Copy · Note on a highlight just made, Copy · Note · Delete on one
  // opened by tapping. Described rather than written out twice so the
  // dividers between them can't be miscounted, and so each button's disabled
  // rule sits beside the shortcut carrying the same rule.
  const actions: PopoverAction[] = !popover
    ? []
    : popover.kind === "failed"
      ? [
          {
            key: "dismiss",
            label: <>Dismiss</>,
            onClick: () => setPopover(null),
            wide: true,
          },
        ]
      : popover.kind === "new"
      ? [
          {
            key: "undo",
            label: <>Undo<Hint>esc</Hint></>,
            onClick: handleUndo,
            disabled: !popover.highlightId || pending,
          },
          { key: "copy", label: copyLabel, onClick: () => runCopy(popover.text), wide: true },
          {
            key: "note",
            label: <>Note<Hint>n</Hint></>,
            onClick: openNoteDialog,
            disabled: !popover.highlightId,
          },
        ]
      : [
          { key: "copy", label: copyLabel, onClick: () => runCopy(popover.text), wide: true },
          { key: "note", label: <>Note<Hint>n</Hint></>, onClick: openNoteDialog },
          {
            key: "delete",
            label: <>Delete<Hint>d</Hint></>,
            onClick: handleDeleteExisting,
            disabled: pending,
            danger: true,
          },
        ];

  const overlay = (
    <>
      {popover && (
        <div
          ref={popoverRef}
          className={`fixed z-50 overflow-hidden rounded-md border bg-background shadow-lg ${
            popover.kind === "failed"
              ? "flex max-w-[min(20rem,90vw)] flex-col border-danger"
              : "flex border-border-strong"
          }`}
        >
          {popover.kind === "failed" && (
            <p className="px-4 pt-3 text-sm text-danger">{popover.message}</p>
          )}
          {actions.map((action, i) => (
            <Fragment key={action.key}>
              {i > 0 && <div className="w-px bg-border-strong" />}
              <button
                onClick={action.onClick}
                disabled={action.disabled}
                className={`${action.wide ? COPY_BUTTON : POPOVER_BUTTON} ${
                  action.danger ? "text-danger" : ""
                }`}
              >
                {action.label}
              </button>
            </Fragment>
          ))}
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
        // On the dialog rather than on the textarea so it still saves once
        // focus has moved on to one of the buttons. Esc is left to the
        // element's own handling, which closes without saving.
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || pending) return;
          e.preventDefault();
          handleSaveNoteDialog();
        }}
        // text-foreground alongside bg-background: a dialog's color is the
        // UA's, not the body's, so the pair has to be set together or the
        // note draft comes out near-invisible on the dark surface.
        className="m-auto w-[min(90vw,28rem)] rounded-lg border border-border-strong bg-background p-6 text-foreground shadow-xl backdrop:bg-black/40"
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
              className={`${FIELD} text-base`}
            />
            {noteError && (
              <p className="text-sm text-danger" role="alert">
                {noteError}
              </p>
            )}
            <div className="flex gap-3">
              <button
                onClick={handleSaveNoteDialog}
                disabled={pending}
                className={`px-4 py-1.5 text-sm ${BUTTON_PRIMARY}`}
              >
                {pending ? (
                  "Saving…"
                ) : (
                  <>
                    Save note<Hint>{modifierLabel()}+Enter</Hint>
                  </>
                )}
              </button>
              <button
                onClick={() => dialogRef.current?.close()}
                className={`px-4 py-1.5 text-sm ${BUTTON_SECONDARY}`}
              >
                Cancel<Hint>esc</Hint>
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );

  return { pending, createAndShow, showExisting, overlay };
}
