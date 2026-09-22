"use client";

import { useRouter } from "next/navigation";
import { BUTTON_PRIMARY, FILTER_FIELD } from "./ui";
import { withParams, type SearchParams } from "@/lib/search-params";
import { SORT_OPTIONS, SORT_PARAM, type LibrarySort } from "@/lib/library-view";
import { TagFilterFields } from "./tag-filter-row";
import { TAG_PARAM } from "@/lib/tag-filter";

/**
 * The library's sort and author controls.
 *
 * They navigate the moment they change rather than waiting for a **Filter**
 * press. The tag chips beside them have always worked that way, and a page
 * where half the controls apply themselves and half need a button is a page
 * where the button gets pressed out of doubt — so the button is gone.
 *
 * The form around them is not decoration: with no JavaScript the selects
 * still submit it, which is what the `<noscript>` button is for. The tag
 * selection rides along as hidden fields, since a GET form sends exactly its
 * own fields and would otherwise clear whatever is picked.
 *
 * Each select is keyed by the value in the address so that going back really
 * does put it back: uncontrolled inputs ignore a changed `defaultValue`, and
 * the key remounts them instead — while leaving the reader's own pick
 * standing during the navigation it just started.
 */
export function LibraryControls({
  params,
  sort,
  author,
  authors,
  selectedTagIds,
}: {
  /** The page's current search params, carried into every navigation. */
  params: SearchParams;
  sort: LibrarySort;
  author: string;
  authors: { id: string; name: string }[];
  selectedTagIds: string[];
}) {
  const router = useRouter();

  return (
    <form method="get" action="/" className="flex flex-wrap items-center gap-3">
      <label htmlFor={SORT_PARAM} className="text-muted">
        Sort
      </label>
      <select
        key={sort}
        id={SORT_PARAM}
        name={SORT_PARAM}
        defaultValue={sort}
        onChange={(e) =>
          router.push(withParams(params, { [SORT_PARAM]: e.target.value }))
        }
        className={`min-w-[10rem] ${FILTER_FIELD}`}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <select
        key={author}
        name="author"
        aria-label="Filter by author"
        defaultValue={author}
        onChange={(e) => router.push(withParams(params, { author: e.target.value }))}
        className={`min-w-[8rem] ${FILTER_FIELD}`}
      >
        <option value="">All authors</option>
        {authors.map((a) => (
          <option key={a.id} value={a.name}>
            {a.name}
          </option>
        ))}
      </select>

      <TagFilterFields selectedIds={selectedTagIds} />
      <CarriedFields params={params} />

      <noscript>
        <button type="submit" className={`px-3 py-1.5 ${BUTTON_PRIMARY}`}>
          Apply
        </button>
      </noscript>
    </form>
  );
}

/**
 * Everything else in the address, restated as hidden fields — the finished
 * shelf being open, and whatever the page learns to remember next.
 *
 * Only a no-JavaScript submit reads these: with JavaScript the selects
 * navigate, carrying the whole address across themselves. They are here so
 * that fallback narrows the library rather than also collapsing the shelf
 * the reader had opened.
 */
function CarriedFields({ params }: { params: SearchParams }) {
  const own = new Set([SORT_PARAM, "author", TAG_PARAM]);

  return (
    <>
      {Object.entries(params).flatMap(([key, value]) => {
        if (own.has(key)) return [];
        const all = typeof value === "string" ? [value] : (value ?? []);
        return all
          .filter((one) => one !== "")
          .map((one, index) => (
            <input key={`${key}-${index}`} type="hidden" name={key} value={one} />
          ));
      })}
    </>
  );
}
