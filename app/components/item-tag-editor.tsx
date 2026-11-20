"use client";

import { useRef, useState } from "react";
import { setItemTags } from "@/app/actions";
import {
  normalizeTagName,
  validateTagName,
  type TagOption,
} from "@/lib/tags";

export type ItemTag = { id: string; name: string };

/**
 * Tagging something already in the library, from its row's menu.
 *
 * Deliberately not the chip row the add screen uses. There the candidates
 * are the handful of tags in play; here they are every tag the reader has,
 * inside a dropdown too narrow to lay them out — so this searches instead,
 * and only shows what the typing matches.
 *
 * Each change is sent as it is made rather than behind a Save. This is the
 * path a back catalogue gets filed through, one item at a time, and a Save
 * button is one more click per item and one more thing to forget on the way
 * out of a menu that closes when you click away from it.
 */
export function ItemTagEditor({
  itemId,
  tags,
  itemTags,
  onDirty,
}: {
  itemId: string;
  /** Every live tag, in the order the pickers offer them. */
  tags: TagOption[];
  itemTags: ItemTag[];
  /** Told once when something has actually been written, so the row behind
   * the menu can be refreshed when it closes rather than on every click. */
  onDirty: () => void;
}) {
  const [selected, setSelected] = useState<ItemTag[]>(itemTags);
  // Captured once, on purpose. Saving re-sorts the server's list by recency,
  // and the page re-renders under the open menu — so a list read straight
  // from the prop would reshuffle after every click, moving the next tag out
  // from under the cursor of someone working down a back catalogue. New tags
  // are appended below rather than sorted in.
  const [candidates, setCandidates] = useState<TagOption[]>(tags);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Writes are chained so two quick clicks land in the order they were made.
  // Each one sends the whole set, so the last to be sent has to be the last
  // to arrive or the item settles on a state the reader already moved off.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const selectedIds = new Set(selected.map((tag) => tag.id));

  // The name as it would be stored: lowercase, tidied. Both what is matched
  // against and what a "Create ..." line offers, so the two cannot disagree
  // about what is about to be made.
  const name = normalizeTagName(query);

  const matches = name
    ? candidates.filter((tag) => tag.name.includes(name))
    : candidates;

  // Offered only when nothing existing has exactly this name — an inexact
  // match is still worth creating past, since "robotics" and "robotics 2026"
  // are different tags.
  const exact = candidates.some((tag) => tag.name === name);
  const canCreate = name !== "" && !exact;

  function commit(next: ItemTag[], newTagNames: string[] = []) {
    setSelected(next);
    setError(null);
    setSaving(true);

    queue.current = queue.current
      .then(() =>
        setItemTags({
          itemId,
          tagIds: next.filter((tag) => tag.id !== "").map((tag) => tag.id),
          newTagNames,
        }),
      )
      .then((saved) => {
        // The server's answer is authoritative about what exists: a name
        // typed here may have resolved to a tag that already existed, under
        // the spelling it was created with.
        setSelected(saved);
        // A tag just created belongs in the list too, or it would be
        // untickable the moment it was taken off.
        setCandidates((current) => {
          const known = new Set(current.map((tag) => tag.id));
          const added = saved
            .filter((tag) => !known.has(tag.id))
            .map((tag) => ({ ...tag, lastUsedAt: null, createdAt: Date.now() }));
          return added.length > 0 ? [...current, ...added] : current;
        });
        onDirty();
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Couldn't save those tags.");
        // Put back what the server still has rather than leaving the menu
        // claiming a change that did not happen.
        setSelected((current) => current.filter((tag) => tag.id !== ""));
      })
      .finally(() => setSaving(false));
  }

  function toggle(tag: ItemTag) {
    commit(
      selectedIds.has(tag.id)
        ? selected.filter((t) => t.id !== tag.id)
        : [...selected, tag],
    );
  }

  function create() {
    const problem = validateTagName(query);
    if (problem) {
      setError(problem);
      return;
    }
    // Held with an empty id until the server gives it one; `commit` sends
    // the name separately and drops the placeholder from the ids it sends.
    commit([...selected, { id: "", name }], [name]);
    setQuery("");
  }

  return (
    <div className="px-3 py-2 text-sm">
      {selected.length > 0 ? (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {selected.map((tag) => (
            <li key={tag.id || `new:${tag.name}`}>
              <button
                type="button"
                disabled={saving && tag.id === ""}
                onClick={() => tag.id !== "" && toggle(tag)}
                aria-label={`Remove tag ${tag.name}`}
                className="border border-foreground bg-foreground px-1.5 py-0.5 text-xs text-background disabled:opacity-50"
              >
                {tag.name} <span aria-hidden>×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-2 text-xs text-muted">No tags on this one yet.</p>
      )}

      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          // Enter takes the single remaining match before it creates
          // anything — having narrowed to one tag, that is the one meant.
          const only = matches.length === 1 ? matches[0] : undefined;
          if (only && !selectedIds.has(only.id)) {
            toggle(only);
            setQuery("");
          } else if (canCreate) {
            create();
          }
        }}
        placeholder="Find or create a tag…"
        aria-label="Find or create a tag"
        className="w-full border border-border-strong bg-transparent px-2 py-1 text-sm lowercase placeholder:normal-case focus:border-foreground focus:outline-none"
      />

      {/* Capped in height rather than in count: every tag stays reachable by
          typing, and a long list scrolls inside the menu instead of running
          off the bottom of the page. */}
      <ul className="mt-2 max-h-40 overflow-y-auto">
        {matches.map((tag) => {
          const on = selectedIds.has(tag.id);
          return (
            <li key={tag.id}>
              <button
                type="button"
                onClick={() => toggle(tag)}
                aria-pressed={on}
                className="flex w-full items-center gap-2 px-1 py-1 text-left text-sm hover:underline"
              >
                <span aria-hidden className="w-3 shrink-0 text-xs">
                  {on ? "✓" : ""}
                </span>
                <span className="truncate">{tag.name}</span>
              </button>
            </li>
          );
        })}

        {canCreate && (
          <li>
            <button
              type="button"
              onClick={create}
              className="flex w-full items-center gap-2 px-1 py-1 text-left text-sm hover:underline"
            >
              <span aria-hidden className="w-3 shrink-0 text-xs">
                +
              </span>
              <span className="truncate">Create “{name}”</span>
            </button>
          </li>
        )}

        {matches.length === 0 && !canCreate && (
          <li className="px-1 py-1 text-xs text-muted">
            {tags.length === 0
              ? "No tags yet — type a name to make one."
              : "Nothing matches."}
          </li>
        )}
      </ul>

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
