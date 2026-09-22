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

/**
 * The same address with some keys replaced — what every control that
 * navigates rather than submits is pointed at.
 *
 * Keys not named in `changes` are carried across untouched, including ones
 * this code knows nothing about, so changing the sort never quietly drops
 * the tags someone picked. A null drops the key instead, which is how a
 * filter is cleared, and a value of `""` is dropped for the same reason:
 * `?author=` is a key with nothing behind it rather than a filter on the
 * empty string.
 */
export function withParams(
  params: SearchParams,
  changes: Record<string, string | string[] | null>,
  pathname = "/",
): string {
  const next = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (key in changes) continue;
    for (const one of values(value)) next.append(key, one);
  }
  for (const [key, value] of Object.entries(changes)) {
    for (const one of values(value)) next.append(key, one);
  }

  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

function values(value: string | string[] | null | undefined): string[] {
  const all = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
  return all.filter((one) => one !== "");
}
