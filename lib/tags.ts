// What makes two tag names the same tag.
//
// A reader typing "Robotics" today and "robotics" next week means one tag,
// not two, and a system that gives them two is worse than one with no tags
// at all: the library looks filed while half of it is filed somewhere the
// reader will not think to look. Uniqueness is therefore decided on the
// normalised form, and the spelling first entered is what gets displayed.

/** The longest a tag name may be. Long enough for "Opportunity B — memo",
 * short enough that a chip stays a chip. */
export const MAX_TAG_NAME_LENGTH = 40;

/**
 * The form a tag name is compared and stored unique on.
 *
 * Case is folded, surrounding space is dropped, and any run of whitespace
 * inside becomes a single space — "opportunity  b" and "Opportunity B" are
 * one tag. Nothing else is stripped: punctuation and accents are part of
 * what the reader meant, and folding them would merge tags that are
 * genuinely different.
 *
 * `toLowerCase` rather than `toLocaleLowerCase`: the comparison has to agree
 * with the database's unique index, and Postgres is not reading the browser's
 * locale. A Turkish dotted I is the price, and it is the right one to pay —
 * disagreeing with the index would mean a duplicate the app cannot see.
 */
export function normalizeTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The spelling stored and shown: the reader's own, with the same whitespace
 * tidying so a stray double space never makes it into a chip. */
export function displayTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/**
 * Validates a name typed into the picker, returning the message to show or
 * null if it is fine.
 */
export function validateTagName(name: string): string | null {
  const display = displayTagName(name);
  if (!display) return "Give the tag a name.";
  if (display.length > MAX_TAG_NAME_LENGTH) {
    return `Tag names are at most ${MAX_TAG_NAME_LENGTH} characters.`;
  }
  return null;
}

/**
 * Drops names that normalise to the same tag, keeping the first spelling of
 * each — the same rule the unique index enforces, applied before the write so
 * that "Robotics, robotics" typed in one sitting is one tag rather than a
 * constraint violation.
 */
export function dedupeTagNames(names: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const name of names) {
    const display = displayTagName(name);
    if (!display) continue;
    const key = normalizeTagName(display);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(display);
  }
  return kept;
}

/** A tag as the pickers and the library rows need it. */
export type TagOption = {
  id: string;
  name: string;
  /** When this tag was last put on an item, or null if it never has been. */
  lastUsedAt: number | null;
  createdAt: number;
  /**
   * Set only where an archived tag still has to be shown — a filter that is
   * already narrowed by one. Archived tags are otherwise left out of every
   * list, which is what archiving is for.
   */
  archived?: boolean;
};

/**
 * The chips a filter row should offer: the ones normally on offer, plus any
 * tag the filter is already narrowed by that is missing from them.
 *
 * A tag can be filtered by and absent from the list at once — archived while
 * a filter on it was open, or live but carried by nothing highlighted on the
 * page that only offers highlighted ones. Leaving it out would show a
 * narrowed library with nothing on screen explaining why, and no chip to
 * click to widen it again.
 *
 * Appended rather than sorted in: these are exceptions, and the order of the
 * ones normally offered is the order the reader has learned.
 */
export function mergeSelectedTags(
  offered: TagOption[],
  selected: TagOption[],
): TagOption[] {
  const known = new Set(offered.map((tag) => tag.id));
  const extra = selected.filter((tag) => !known.has(tag.id));
  return extra.length > 0 ? [...offered, ...extra] : offered;
}

/**
 * The order tags are offered in: most recently used first, then — for a tag
 * made but not yet put on anything — most recently created.
 *
 * A tag just created is the one the reader is most likely to reach for next,
 * and it has no use to sort by; without the second key it would sink to the
 * bottom of the list the moment it was made, which is precisely when it is
 * wanted. Ties break on name so the order is stable rather than dependent on
 * whatever order the database returned.
 */
export function sortTagsByRecency<T extends TagOption>(tags: T[]): T[] {
  return [...tags].sort((a, b) => {
    if (a.lastUsedAt !== null && b.lastUsedAt !== null) {
      if (a.lastUsedAt !== b.lastUsedAt) return b.lastUsedAt - a.lastUsedAt;
    } else if (a.lastUsedAt !== null) {
      return -1;
    } else if (b.lastUsedAt !== null) {
      return 1;
    }
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return a.name.localeCompare(b.name);
  });
}

/** How many chips the picker shows before "Show all". */
export const VISIBLE_TAG_CHIPS = 8;

/**
 * Which chips the picker shows while collapsed.
 *
 * The first `VISIBLE_TAG_CHIPS`, plus any selected tag that falls outside
 * them — kept in sorted position, not pulled to the front. A chip that
 * disappeared the moment the row collapsed would leave the reader unable to
 * check what they had picked before saving, which is worse than a row one
 * chip too long.
 *
 * Selected tags inside the window still count towards it, so the row does
 * not quietly grow by one every time something in it is tapped. Only a
 * selection reached by expanding costs extra width, which is the only case
 * where the extra width buys anything.
 *
 * `tags` is expected in the order sortTagsByRecency gives.
 */
export function visibleTagChips<T extends { id: string }>(
  tags: T[],
  selectedIds: ReadonlySet<string>,
  expanded: boolean,
): T[] {
  if (expanded) return tags;

  const shown = new Set(tags.slice(0, VISIBLE_TAG_CHIPS).map((tag) => tag.id));
  return tags.filter((tag) => shown.has(tag.id) || selectedIds.has(tag.id));
}
