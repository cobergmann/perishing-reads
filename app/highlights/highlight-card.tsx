"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { copyText } from "@/lib/clipboard";
import { deleteHighlight, updateHighlightNote } from "@/app/items/[id]/actions";
import { highlightHref } from "@/lib/highlight-anchor";

// The reader can already copy a passage, write a note on it and delete it,
// all from the toolbar in use-highlight-popover. Away from the reader those
// same three things were only reachable by opening the article and finding
// the passage again, so the list carries them too — the same actions, the
// same server actions behind them, minus the keyboard shortcuts, which
// belong to a toolbar that only ever addresses one highlight at a time.

// Long enough to read, short enough to be gone before the next copy.
const COPY_FEEDBACK_MS = 2000;

// Split so that no two of these ever set a text colour on the same element:
// utilities of equal specificity are resolved by their order in the generated
// stylesheet, not by their order in the class attribute, so a `text-danger`
// appended to a string already carrying `text-muted` silently loses and the
// destructive action comes out looking like the rest.
const ACTION = "underline underline-offset-2 disabled:opacity-50";
const NEUTRAL_ACTION = `${ACTION} text-muted hover:text-foreground`;
const DANGER_ACTION = `${ACTION} text-danger hover:opacity-75`;

export function HighlightCard({
  highlightId,
  itemId,
  itemTitle,
  text,
  note,
}: {
  highlightId: string;
  itemId: string;
  itemTitle: string;
  text: string;
  note: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [noteDraft, setNoteDraft] = useState(note ?? "");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), COPY_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    // Out of the reader the quote arrives without its surroundings, so the
    // copy carries the title with it — pasted somewhere else, a bare passage
    // with no source is the thing you end up hunting for later.
    setCopied(await copyText(`“${text}”\n\n— ${itemTitle}`));
  }

  function handleSaveNote() {
    startTransition(async () => {
      await updateHighlightNote({
        highlightId,
        // Same rule as the reader's note dialog: an emptied note is no note,
        // not an empty one.
        note: noteDraft.trim() || null,
      });
      setEditing(false);
      router.refresh();
    });
  }

  function handleDelete() {
    startTransition(async () => {
      await deleteHighlight({ highlightId });
      router.refresh();
    });
  }

  return (
    <li className="border-b border-border pb-8">
      {/* The quote is the link back to the passage, not the whole card: the
          actions below it are buttons, and nesting them inside a link makes
          every one of them a navigation waiting to happen. */}
      <Link
        href={highlightHref(itemId, highlightId)}
        className="group block"
      >
        <blockquote className="font-reading text-lg leading-relaxed group-hover:underline decoration-border-strong underline-offset-4">
          &ldquo;{text}&rdquo;
        </blockquote>
      </Link>

      {editing ? (
        <div className="mt-3 space-y-3">
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Add a note…"
            rows={3}
            autoFocus
            // Enter alone belongs to the note — it can run to paragraphs.
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setEditing(false);
                setNoteDraft(note ?? "");
                return;
              }
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || pending) return;
              e.preventDefault();
              handleSaveNote();
            }}
            // text-base (16px), not text-sm: iOS Safari zooms the page in on
            // focus for anything smaller and never zooms back out.
            className="w-full border border-border-strong bg-transparent px-3 py-2 text-base focus:outline-none focus:border-foreground"
          />
          <div className="flex gap-3 text-sm">
            <button
              type="button"
              onClick={handleSaveNote}
              disabled={pending}
              className="border border-foreground bg-foreground px-3 py-1 text-background disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save note"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setNoteDraft(note ?? "");
              }}
              disabled={pending}
              className="border border-border-strong px-3 py-1"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        note && <p className="mt-3 text-sm text-muted italic">{note}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button type="button" onClick={handleCopy} className={NEUTRAL_ACTION}>
          {copied === null ? "Copy" : copied ? "Copied" : "Copy failed"}
        </button>
        {!editing && (
          <button
            type="button"
            onClick={() => {
              setNoteDraft(note ?? "");
              setEditing(true);
            }}
            className={NEUTRAL_ACTION}
          >
            {note ? "Edit note" : "Add note"}
          </button>
        )}
        {confirmingDelete ? (
          <>
            <span className="text-muted">
              Delete this highlight{note ? " and its note" : ""}?
            </span>
            <button
              type="button"
              onClick={handleDelete}
              disabled={pending}
              className={DANGER_ACTION}
            >
              {pending ? "Deleting…" : "Yes, delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={pending}
              className={NEUTRAL_ACTION}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            className={DANGER_ACTION}
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}
