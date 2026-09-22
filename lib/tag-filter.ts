import { stringArrayParam, type SearchParams } from "@/lib/search-params";

/** The search-param key the library filters tags on. */
export const TAG_PARAM = "tag";

/**
 * The library's address with one tag switched on or off, everything else
 * left as it stands.
 *
 * Tags are held in the URL by **id** rather than by name. A name in the
 * address would read better, but renaming a tag would then quietly break
 * every link and bookmark pointing at it — and renaming is coming. An id the
 * reader never types is the cheaper thing to have to live with.
 *
 * The other filters are carried across untouched, including keys this file
 * knows nothing about, so narrowing by tag never silently drops the search
 * term someone already typed.
 */
export function toggleTagHref(
  params: SearchParams,
  tagId: string,
  pathname = "/",
): string {
  const next = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (key === TAG_PARAM) continue;
    for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      if (one !== "") next.append(key, one);
    }
  }

  const current = stringArrayParam(params, TAG_PARAM);
  const wanted = current.includes(tagId)
    ? current.filter((id) => id !== tagId)
    : [...current, tagId];

  for (const id of wanted) next.append(TAG_PARAM, id);

  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}
