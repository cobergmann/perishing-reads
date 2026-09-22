"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BUTTON_PRIMARY, FILTER_FIELD } from "./ui";
import { withParams, type SearchParams } from "@/lib/search-params";
import { SORT_OPTIONS, SORT_PARAM, type LibrarySort } from "@/lib/library-view";

/**
 * The library's two controls, which are deliberately not in the same place.
 *
 * Sorting and filtering answer different questions — *in what order* and
 * *which articles* — and grouping them by the shape of the control rather
 * than by what they do is what made the old row hard to read: a sort sat
 * beside an author filter while the tag chips, also a filter, were exiled to
 * their own line. So the author dropdown joins the chips under one **Filter**
 * label, and the sort moves down to sit on the list it orders.
 *
 * Both apply the moment they change rather than waiting for a **Filter**
 * press. The chips have always worked that way, and a row where half the
 * controls apply themselves and half wait for a button is a row where the
 * button gets pressed out of doubt.
 */
export function AuthorFilter({
  params,
  author,
  authors,
}: {
  /** The page's current search params, carried into every navigation. */
  params: SearchParams;
  author: string;
  authors: { id: string; name: string }[];
}) {
  const router = useRouter();

  return (
    <ParamForm params={params} own={["author"]}>
      <select
        // Keyed by the value in the address so going back really does put it
        // back: an uncontrolled select ignores a changed `defaultValue`, and
        // remounting it is what re-reads one — while leaving the reader's own
        // pick standing during the navigation it just started.
        key={author}
        name="author"
        aria-label="Filter by author"
        defaultValue={author}
        onChange={(e) => router.push(withParams(params, { author: e.target.value }))}
        // Capped, because a select is as wide as its longest option and one
        // author with two names would otherwise take the whole row and push
        // the chips beside it onto a line of their own.
        className={`min-w-[8rem] max-w-[12rem] ${FILTER_FIELD}`}
      >
        <option value="">All authors</option>
        {authors.map((a) => (
          <option key={a.id} value={a.name}>
            {a.name}
          </option>
        ))}
      </select>
    </ParamForm>
  );
}

/** The order the shelves come in — parked above the list, not among the filters. */
export function SortControl({
  params,
  sort,
}: {
  params: SearchParams;
  sort: LibrarySort;
}) {
  const router = useRouter();

  return (
    <ParamForm params={params} own={[SORT_PARAM]} className="ml-auto">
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
        className={`min-w-[10rem] max-w-[12rem] ${FILTER_FIELD}`}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </ParamForm>
  );
}

/**
 * A control that navigates, wrapped in the form it would be without
 * JavaScript.
 *
 * The form is not decoration: with no JavaScript the select still submits it,
 * which is what the `<noscript>` button is for. Everything else in the
 * address rides along as hidden fields — the tags picked, the finished shelf
 * being open — since a GET form sends exactly its own fields and would
 * otherwise clear them.
 */
function ParamForm({
  params,
  own,
  className = "",
  children,
}: {
  params: SearchParams;
  /** The keys this form's own controls write. Everything else is carried. */
  own: string[];
  className?: string;
  children: ReactNode;
}) {
  const mine = new Set(own);

  return (
    <form
      method="get"
      action="/"
      className={`flex flex-wrap items-center gap-2 ${className}`}
    >
      {children}

      {Object.entries(params).flatMap(([key, value]) => {
        if (mine.has(key)) return [];
        const all = typeof value === "string" ? [value] : (value ?? []);
        return all
          .filter((one) => one !== "")
          .map((one, index) => (
            <input key={`${key}-${index}`} type="hidden" name={key} value={one} />
          ));
      })}

      <noscript>
        <button type="submit" className={`px-3 py-1.5 ${BUTTON_PRIMARY}`}>
          Apply
        </button>
      </noscript>
    </form>
  );
}
