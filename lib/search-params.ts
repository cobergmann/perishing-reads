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
