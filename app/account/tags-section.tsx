"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteTag, renameTag, setTagArchived } from "@/app/actions";
import { BUTTON_DANGER, BUTTON_SECONDARY } from "@/app/components/ui";
import { MAX_TAG_NAME_LENGTH, type TagOption } from "@/lib/tags";

export type ManagedTag = TagOption & { itemCount: number };

/**
 * Renaming, archiving and deleting tags.
 *
 * Here rather than in the pickers because none of it belongs to the moment of
 * filing something: a reader tagging an article is not deciding whether a
 * project is over. Keeping the three together also means there is one place
 * to look when a tag is wrong, instead of three places each doing a third of
 * the job.
 */
export function TagsSection({ tags }: { tags: ManagedTag[] }) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  function run(work: () => Promise<unknown>) {
    setError(null);
    startTransition(async () => {
      try {
        await work();
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "That didn’t work.");
      }
    });
  }

  function save(tagId: string) {
    const name = draft;
    setEditing(null);
    setError(null);
    startTransition(async () => {
      // A refusal comes back as a value rather than an exception — see
      // renameTag — so it is read here rather than caught.
      const result = await renameTag({ tagId, name });
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  const live = tags.filter((tag) => !tag.archived);
  const archived = tags.filter((tag) => tag.archived);

  return (
    <section className="space-y-3 border-t border-border pt-6">
      <h2 className="text-sm font-medium">Tags</h2>

      {tags.length === 0 ? (
        <p className="text-sm text-muted">
          No tags yet. You can add them when you bring something in, or from
          any article’s menu in the library.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">
            Renaming one changes it everywhere. Archiving keeps a tag and what
            it’s on, but stops offering it when you’re tagging or filtering —
            for a project you’ve finished with rather than one you got wrong.
          </p>

          <ul className="space-y-1">
            {live.map((tag) => (
              <TagRow
                key={tag.id}
                tag={tag}
                pending={pending}
                editing={editing === tag.id}
                confirming={confirming === tag.id}
                draft={draft}
                onDraft={setDraft}
                onStartEdit={() => {
                  setEditing(tag.id);
                  setDraft(tag.name);
                  setConfirming(null);
                }}
                onCancelEdit={() => setEditing(null)}
                onSave={() => save(tag.id)}
                onArchive={() =>
                  run(() => setTagArchived({ tagId: tag.id, archived: true }))
                }
                onConfirmDelete={() => setConfirming(tag.id)}
                onCancelDelete={() => setConfirming(null)}
                onDelete={() => {
                  setConfirming(null);
                  run(() => deleteTag({ tagId: tag.id }));
                }}
              />
            ))}
          </ul>

          {archived.length > 0 && (
            <>
              <h3 className="pt-2 text-xs tracking-wide text-muted uppercase">
                Archived
              </h3>
              <ul className="space-y-1">
                {archived.map((tag) =>
                  confirming === tag.id ? (
                    <DeleteConfirmRow
                      key={tag.id}
                      tag={tag}
                      pending={pending}
                      onCancel={() => setConfirming(null)}
                      onDelete={() => {
                        setConfirming(null);
                        run(() => deleteTag({ tagId: tag.id }));
                      }}
                    />
                  ) : (
                    <li
                      key={tag.id}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm text-muted">
                        {tag.name}{" "}
                        <span className="text-xs">({tag.itemCount})</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() =>
                            run(() =>
                              setTagArchived({ tagId: tag.id, archived: false }),
                            )
                          }
                          className={`px-2 py-1 text-xs ${BUTTON_SECONDARY}`}
                        >
                          Restore
                        </button>
                        {/* Archiving a tag is often the step before being sure
                            it is finished with. Sending someone back through
                            Restore to get rid of it would make them put a tag
                            back in every picker to take it out of existence. */}
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => setConfirming(tag.id)}
                          className="px-2 py-1 text-xs text-danger underline underline-offset-2"
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  ),
                )}
              </ul>
            </>
          )}
        </>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}
    </section>
  );
}

function TagRow({
  tag,
  pending,
  editing,
  confirming,
  draft,
  onDraft,
  onStartEdit,
  onCancelEdit,
  onSave,
  onArchive,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
}: {
  tag: ManagedTag;
  pending: boolean;
  editing: boolean;
  confirming: boolean;
  draft: string;
  onDraft: (value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onArchive: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}) {
  if (editing) {
    return (
      <li className="flex items-center gap-2 py-1">
        {/* Shown lowercase because that is what will be stored: a rename
            typed in title case is not refused, it is just lowercased, and
            the field saying so beforehand beats the list disagreeing with
            it afterwards. */}
        <input
          autoFocus
          value={draft}
          maxLength={MAX_TAG_NAME_LENGTH}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSave();
            } else if (e.key === "Escape") {
              onCancelEdit();
            }
          }}
          aria-label={`New name for ${tag.name}`}
          className="min-w-0 flex-1 border border-border-strong bg-transparent px-2 py-1 text-sm lowercase focus:border-foreground focus:outline-none"
        />
        <button
          type="button"
          disabled={pending}
          onClick={onSave}
          className={`px-2 py-1 text-xs ${BUTTON_SECONDARY}`}
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancelEdit}
          className="px-2 py-1 text-xs text-muted underline underline-offset-2"
        >
          Cancel
        </button>
      </li>
    );
  }

  if (confirming) {
    return (
      <DeleteConfirmRow
        tag={tag}
        pending={pending}
        onDelete={onDelete}
        onCancel={onCancelDelete}
      />
    );
  }

  return (
    <li className="flex items-center justify-between gap-3 py-1">
      <span className="min-w-0 flex-1 truncate text-sm">
        {tag.name}{" "}
        <span className="text-xs text-muted">({tag.itemCount})</span>
      </span>
      <div className="flex shrink-0 items-center gap-2 text-xs">
        <button
          type="button"
          disabled={pending}
          onClick={onStartEdit}
          className="text-muted underline underline-offset-2 hover:text-foreground"
        >
          Rename
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onArchive}
          className="text-muted underline underline-offset-2 hover:text-foreground"
        >
          Archive
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onConfirmDelete}
          className="text-danger underline underline-offset-2"
        >
          Delete
        </button>
      </div>
    </li>
  );
}

/**
 * The same question wherever a tag is deleted from, archived or not.
 *
 * What is actually lost is named, since "delete" on a tag could as easily be
 * read as deleting what it is on — and the count is the part worth reading
 * twice, because it is the only thing that distinguishes a typo nobody used
 * from a tag carrying a year of reading.
 */
function DeleteConfirmRow({
  tag,
  pending,
  onDelete,
  onCancel,
}: {
  tag: ManagedTag;
  pending: boolean;
  onDelete: () => void;
  onCancel: () => void;
}) {
  return (
    <li className="flex items-center gap-2 py-1 text-sm">
      <span className="min-w-0 flex-1">
        Delete “{tag.name}”? It comes off{" "}
        {tag.itemCount === 1 ? "1 article" : `${tag.itemCount} articles`};
        nothing you’ve read is removed.
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={onDelete}
        className={`px-2 py-1 text-xs ${BUTTON_DANGER}`}
      >
        Delete
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="px-2 py-1 text-xs text-muted underline underline-offset-2"
      >
        Cancel
      </button>
    </li>
  );
}
