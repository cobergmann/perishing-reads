"use client";

import { useState } from "react";
import Link from "next/link";
import { toggleTagHref, TAG_PARAM } from "@/lib/tag-filter";
import { visibleTagChips, VISIBLE_TAG_CHIPS, type TagOption } from "@/lib/tags";
import type { SearchParams } from "@/lib/search-params";

/**
 * Narrowing the library by tag.
 *
 * Links rather than form fields, so one click filters. The row sits beside a
 * form that is submitted with a button, and making tags work the same way
 * would mean two clicks to do the thing the chips exist to make cheap — the
 * form carries the current selection as hidden inputs instead, so submitting
 * it keeps whatever is picked here.
 *
 * Selecting two tags widens rather than narrows: an item matching either is
 * shown. That is the useful reading for a reason-for-reading — "everything
 * for opportunity B or C" is a question people have, "everything that is
 * both" is not — while the other filters go on narrowing as they always did.
 */
export function TagFilterRow({
  tags,
  selectedIds,
  params,
  pathname = "/",
  label = "Tags",
}: {
  tags: TagOption[];
  selectedIds: string[];
  /** The page's current search params, carried into every chip's href. */
  params: SearchParams;
  /** The page the chips filter — the library, or the highlights register. */
  pathname?: string;
  /**
   * What the row is called, or null where something else already says it.
   * The library sits the chips inside a group headed **Filter**, next to the
   * author dropdown; a second label there would name one half of a group
   * whose two halves do the same job.
   */
  label?: string | null;
}) {
  const [expanded, setExpanded] = useState(false);

  const selected = new Set(selectedIds);
  const visible = visibleTagChips(tags, selected, expanded);
  const hiddenCount = tags.length - visible.length;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {label && <span className="text-muted">{label}</span>}

      {visible.map((tag) => {
        const on = selected.has(tag.id);
        return (
          <Link
            key={tag.id}
            href={toggleTagHref(params, tag.id, pathname)}
            aria-pressed={on}
            className={`border px-2.5 py-1 ${
              on
                ? "border-foreground bg-foreground text-background"
                : "border-border-strong hover:bg-black/[.03]"
            }`}
          >
            {tag.name}
            {/* Only ever shown on a tag the filter is already narrowed by:
                archiving takes a tag out of this row, so the one place it can
                still appear is where leaving it out would hide why the page
                is narrowed. Saying so is what stops it reading as a bug. */}
            {tag.archived && (
              <span className="ml-1.5 text-xs opacity-70">archived</span>
            )}
          </Link>
        );
      })}

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="text-muted underline underline-offset-2"
        >
          Show all ({hiddenCount} more)
        </button>
      )}
      {expanded && tags.length > VISIBLE_TAG_CHIPS && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="text-muted underline underline-offset-2"
        >
          Show fewer
        </button>
      )}
    </div>
  );
}

/**
 * The selection, restated as hidden fields so the filter form's own submit
 * does not throw it away.
 *
 * Without these, picking a tag and then pressing Filter would clear the tag —
 * a GET form sends exactly its own fields and nothing else that happens to be
 * in the address bar.
 */
export function TagFilterFields({ selectedIds }: { selectedIds: string[] }) {
  return (
    <>
      {selectedIds.map((id) => (
        <input key={id} type="hidden" name={TAG_PARAM} value={id} />
      ))}
    </>
  );
}
