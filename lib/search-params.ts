// A route's search params arrive as string | string[] | undefined. Every page
// here wants the same thing from them — the single string, or nothing — and
// each was writing the same ternary inline.

export type SearchParams = Record<string, string | string[] | undefined>;

export function stringParam(
  params: SearchParams,
  key: string,
): string {
  const value = params[key];
  return typeof value === "string" ? value : "";
}

/**
 * Every value for a key that may repeat — `?tag=a&tag=b`.
 *
 * One value arrives as a string and several as an array, so a caller that
 * wants a list has to handle both. Blanks are dropped: `?tag=` is a key with
 * nothing behind it, not a filter on the empty string.
 */
export function stringArrayParam(
  params: SearchParams,
  key: string,
): string[] {
  const value = params[key];
  const all = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
  return [...new Set(all.filter((v) => v !== ""))];
}
