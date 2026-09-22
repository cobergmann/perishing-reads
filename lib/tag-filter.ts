import {
  stringArrayParam,
  withParams,
  type SearchParams,
} from "@/lib/search-params";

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
 * knows nothing about, so narrowing by tag never silently drops the sort or
 * the author already picked.
 */
export function toggleTagHref(
  params: SearchParams,
  tagId: string,
  pathname = "/",
): string {
  const current = stringArrayParam(params, TAG_PARAM);
  const wanted = current.includes(tagId)
    ? current.filter((id) => id !== tagId)
    : [...current, tagId];

  return withParams(params, { [TAG_PARAM]: wanted }, pathname);
}
