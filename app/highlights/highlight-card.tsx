"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { copyText } from "@/lib/clipboard";
import { deleteHighlight, updateHighlightNote } from "@/app/items/[id]/actions";
import { highlightHref } from "@/lib/highlight-anchor";

// The same copy/note/delete the reader's toolbar offers, on a highlight
// reached from the list instead of from the passage.

const COPY_FEEDBACK_MS = 2000;

// One colour utility per element. Two of equal specificity resolve by their
// order in the generated stylesheet, not in the class attribute, so a
// `text-danger` appended to a string already carrying `text-muted` loses.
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

  function closeEditor() {
    setEditing(false);
    setNoteDraft(note ?? "");
  }

  async function handleCopy() {
    // The list is where a quote leaves the app, so it takes its source with it.
    setCopied(await copyText(`“${text}”\n\n— ${itemTitle}`));
  }

  function handleSaveNote() {
    startTransition(async () => {
      // As in the reader's note dialog, an emptied note is no note.
      await updateHighlightNote({ highlightId, note: noteDraft.trim() || null });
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
      {/* The quote is the link, not the whole card — the actions are buttons. */}
      <Link href={highlightHref(itemId, highlightId)} className="group block">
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
            // Bare Enter belongs to the note; the reader's dialog saves on the
            // same modified Enter.
            onKeyDown={(e) => {
              if (e.key === "Escape") return closeEditor();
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
              onClick={closeEditor}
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
