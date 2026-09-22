// How the library arranges itself: what order the rows come in, and which of
// the three shelves each one sits on.
//
// Pure, and deliberately not part of the query. The shelves are decided by
// `progress`, which Prisma can order by but cannot group by, and the one sort
// that reads oddly in SQL — shortest first, with the items that have no
// countable text last — is a single comparator here. The library is fetched
// whole in any case, so there is nothing to page past.

/** The search-param keys the library's own controls live under. */
export const SORT_PARAM = "sort";
export const FINISHED_PARAM = "finished";

export type LibrarySort = "read" | "added" | "short";

/**
 * The orders on offer, in the order the dropdown lists them.
 *
 * "Recently read" leads because it is the one that answers *where was I*,
 * and because of what it does to the rest of the page for free: an item
 * nobody has opened has no read date, so under this order the unread shelf
 * falls back to newest-first — which is what you want there anyway — while
 * the reading shelf comes back in the order you last touched it.
 */
export const SORT_OPTIONS: { value: LibrarySort; label: string }[] = [
  { value: "read", label: "Recently read" },
  { value: "added", label: "Recently added" },
  { value: "short", label: "Shortest first" },
];

export const DEFAULT_SORT: LibrarySort = "read";

/** A sort out of the address, or the default for anything else. */
export function parseSort(value: string): LibrarySort {
  return SORT_OPTIONS.some((option) => option.value === value)
    ? (value as LibrarySort)
    : DEFAULT_SORT;
}

/**
 * What ordering and shelving need from an item — no more, so the comparators
 * can be exercised without a database row.
 */
export type LibraryRow = {
  progress: number;
  wordCount: number;
  createdAt: Date;
  /** When progress on this item last moved, or null if it never has. */
  lastReadAt: Date | null;
};

export type Shelves<T> = {
  /** Started and not finished — what the reader is in the middle of. */
  reading: T[];
  /** Never opened, or reset back to the start: ready to be picked up. */
  ready: T[];
  /** Read to the end. */
  finished: T[];
};

/**
 * Splits the library by how far through each item the reader is.
 *
 * The order within each shelf is whatever it arrived in, so this is applied
 * after `orderLibrary` rather than doing its own sorting — one place decides
 * order, one place decides shelves.
 */
export function splitShelves<T extends LibraryRow>(items: T[]): Shelves<T> {
  return {
    reading: items.filter((item) => item.progress > 0 && item.progress < 100),
    ready: items.filter((item) => item.progress <= 0),
    finished: items.filter((item) => item.progress >= 100),
  };
}

/**
 * The library in the order asked for, newest-added breaking every tie.
 *
 * Returns a new array: the caller's is a query result that other things on
 * the page also read.
 */
export function orderLibrary<T extends LibraryRow>(
  items: T[],
  sort: LibrarySort,
): T[] {
  return [...items].sort(comparators[sort]);
}

type Comparator<T extends LibraryRow> = (a: T, b: T) => number;

const byNewest: Comparator<LibraryRow> = (a, b) =>
  b.createdAt.getTime() - a.createdAt.getTime();

const comparators: Record<LibrarySort, Comparator<LibraryRow>> = {
  added: byNewest,

  // Read most recently first, and anything never read after all of them —
  // not before them, which is where a missing date sorted as zero would put
  // it. Among those, newest added: they have no reading history to order by,
  // and the newest arrival is the likeliest thing to be looking for.
  read: (a, b) => {
    const left = a.lastReadAt?.getTime() ?? null;
    const right = b.lastReadAt?.getTime() ?? null;
    if (left === null && right === null) return byNewest(a, b);
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left || byNewest(a, b);
  },

  // Shortest first answers "what can I finish before this train arrives",
  // which is why an item with no countable text — a scanned PDF with no text
  // layer — goes last rather than first. Zero words is the absence of an
  // estimate, not a one-second read, and the library already declines to show
  // a time for it.
  short: (a, b) => {
    const left = a.wordCount > 0 ? a.wordCount : Infinity;
    const right = b.wordCount > 0 ? b.wordCount : Infinity;
    return left - right || byNewest(a, b);
  },
};
