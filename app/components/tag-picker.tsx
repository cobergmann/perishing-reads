"use client";

import { useMemo, useState } from "react";
import {
  displayTagName,
  normalizeTagName,
  validateTagName,
  visibleTagChips,
  VISIBLE_TAG_CHIPS,
  type TagOption,
} from "@/lib/tags";
import { LABEL } from "./ui";

export type TagSelection = {
  /** Existing tags the reader has picked. */
  tagIds: string[];
  /** Names typed here that no tag exists for yet. Created with the item, so
   * abandoning the screen leaves nothing behind. */
  newTagNames: string[];
};

export const EMPTY_TAG_SELECTION: TagSelection = { tagIds: [], newTagNames: [] };

const CHIP_BASE =
  "border px-2.5 py-1 text-sm transition-colors disabled:opacity-50";
const CHIP_ON = "border-foreground bg-foreground text-background";
const CHIP_OFF = "border-border-strong hover:bg-black/[.03]";

/**
 * Picking a reader's own tags, as a row of chips rather than a dropdown.
 *
 * A dropdown asks to be opened, read and chosen from — a decision, on a
 * screen that already refuses to save without an author. Chips are a row you
 * are reading past anyway, and filing becomes one tap in it.
 *
 * Only the first `VISIBLE_TAG_CHIPS` are shown, most recently used first;
 * the rest are behind "Show all". Anything selected stays visible whatever
 * the cut-off says, since a chip that vanished the moment it was collapsed
 * would make the selection impossible to check before saving.
 */
export function TagPicker({
  tags,
  value,
  onChange,
  disabled = false,
}: {
  tags: TagOption[];
  value: TagSelection;
  onChange: (next: TagSelection) => void;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);

  const selectedIds = useMemo(() => new Set(value.tagIds), [value.tagIds]);

  const visible = useMemo(
    () => visibleTagChips(tags, selectedIds, expanded),
    [expanded, tags, selectedIds],
  );

  const hiddenCount = tags.length - visible.length;

  function toggle(tagId: string) {
    const next = selectedIds.has(tagId)
      ? value.tagIds.filter((id) => id !== tagId)
      : [...value.tagIds, tagId];
    onChange({ ...value, tagIds: next });
  }

  function removeNewName(name: string) {
    onChange({
      ...value,
      newTagNames: value.newTagNames.filter((n) => n !== name),
    });
  }

  function addDraft() {
    const problem = validateTagName(draft);
    if (problem) {
      setDraftError(problem);
      return;
    }

    const name = displayTagName(draft);
    const key = normalizeTagName(name);

    // Typing the name of a tag that already exists selects it rather than
    // making a second one — the same rule the unique index enforces, applied
    // where the reader can still see what happened.
    const existing = tags.find((tag) => normalizeTagName(tag.name) === key);
    if (existing) {
      if (!selectedIds.has(existing.id)) toggle(existing.id);
      setDraft("");
      setDraftError(null);
      return;
    }

    if (value.newTagNames.some((n) => normalizeTagName(n) === key)) {
      setDraft("");
      setDraftError(null);
      return;
    }

    onChange({ ...value, newTagNames: [...value.newTagNames, name] });
    setDraft("");
    setDraftError(null);
  }

  return (
    <div>
      <span className={LABEL}>Tags — optional, and you can add more later</span>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {visible.map((tag) => {
          const on = selectedIds.has(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              onClick={() => toggle(tag.id)}
              className={`${CHIP_BASE} ${on ? CHIP_ON : CHIP_OFF}`}
            >
              {tag.name}
            </button>
          );
        })}

        {/* A name typed here has no tag behind it yet, so it cannot be
            toggled — only taken back off. */}
        {value.newTagNames.map((name) => (
          <button
            key={`new:${name}`}
            type="button"
            disabled={disabled}
            onClick={() => removeNewName(name)}
            aria-label={`Remove new tag ${name}`}
            className={`${CHIP_BASE} ${CHIP_ON}`}
          >
            {name} <span aria-hidden>×</span>
          </button>
        ))}

        {hiddenCount > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setExpanded(true)}
            className="text-sm text-muted underline underline-offset-2"
          >
            Show all ({hiddenCount} more)
          </button>
        )}
        {expanded && tags.length > VISIBLE_TAG_CHIPS && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setExpanded(false)}
            className="text-sm text-muted underline underline-offset-2"
          >
            Show fewer
          </button>
        )}
      </div>

      {/* Said here and only here. Someone who has just expanded a long row is
          the one person for whom archiving is worth mentioning — and their
          own click is the signal, so nothing has to guess whether a project
          is finished. */}
      {expanded && tags.length > VISIBLE_TAG_CHIPS && (
        <p className="mt-2 text-xs text-muted">
          Tags you&rsquo;ve finished with can be archived, which takes them out
          of this row without losing anything.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-start gap-2">
        <div className="min-w-[12rem] flex-1">
          <input
            value={draft}
            disabled={disabled}
            onChange={(e) => {
              setDraft(e.target.value);
              if (draftError) setDraftError(null);
            }}
            onKeyDown={(e) => {
              // Enter here means "add this tag", not "submit the screen" —
              // there is a Save button below and this field is not it.
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
            placeholder="New tag…"
            aria-label="New tag name"
            aria-invalid={draftError !== null}
            className={`w-full border border-border-strong bg-transparent px-3 py-1.5 text-sm focus:border-foreground focus:outline-none ${
              draftError ? "border-danger bg-danger-bg" : ""
            }`}
          />
        </div>
        <button
          type="button"
          disabled={disabled || draft.trim() === ""}
          onClick={addDraft}
          className="border border-border-strong px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Add
        </button>
      </div>

      {draftError && <p className="mt-2 text-sm text-danger">{draftError}</p>}
    </div>
  );
}
