// What a tag name is, and what makes two of them the same tag.
//
// Tag names are lowercase. Not "compared in lowercase" — stored and shown
// that way, so there is only ever one spelling of a tag and nothing has to
// decide which of two to display. A reader typing "Robotics" today and
// "robotics" next week gets one tag either way; the difference is that the
// library no longer shows a row of chips in whatever case each happened to
// be typed in first, which is noise in a row whose whole job is to be
// scanned past.

/** The longest a tag name may be. Long enough for "opportunity b — memo",
 * short enough that a chip stays a chip. */
export const MAX_TAG_NAME_LENGTH = 40;

/**
 * The one form of a tag name: what is stored, what is shown, and what
 * uniqueness is decided on.
 *
 * Case is folded, surrounding space is dropped, and any run of whitespace
 * inside becomes a single space — "opportunity  b" and "Opportunity B" are
 * one tag. Nothing else is stripped: punctuation and accents are part of
 * what the reader meant, and folding them would merge tags that are
 * genuinely different.
 *
 * `toLowerCase` rather than `toLocaleLowerCase`: the result has to agree
 * with the database's unique index, and Postgres is not reading the
 * browser's locale. A Turkish dotted I is the price, and it is the right one
 * to pay — disagreeing with the index would mean a duplicate the app cannot
 * see.
 */
export function normalizeTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Validates a name typed into a picker, returning the message to show or
 * null if it is fine.
 */
export function validateTagName(name: string): string | null {
  const normalized = normalizeTagName(name);
  if (!normalized) return "Give the tag a name.";
  if (normalized.length > MAX_TAG_NAME_LENGTH) {
    return `Tag names are at most ${MAX_TAG_NAME_LENGTH} characters.`;
  }
  return null;
}

/**
 * Drops names that mean the same tag, keeping the first of each — the same
 * rule the unique index enforces, applied before the write so that
 * "Robotics, robotics" typed in one sitting is one tag rather than a
 * constraint violation.
 */
export function dedupeTagNames(names: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const name of names) {
    const normalized = normalizeTagName(name);
    if (!normalized) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    kept.push(normalized);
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

// --- what a picker has chosen, and the tag still being typed --------------

/** What a tag picker has chosen: tags that exist, and names that do not yet. */
export type TagSelection = {
  /** Existing tags the reader has picked. */
  tagIds: string[];
  /** Names typed into the picker that no tag exists for yet. Created with the
   * item, so abandoning the screen leaves nothing behind. */
  newTagNames: string[];
};

export const EMPTY_TAG_SELECTION: TagSelection = { tagIds: [], newTagNames: [] };

/**
 * Takes the name currently in a picker's text field and folds it into the
 * selection — what **Add**, Enter, and saving the item all do.
 *
 * Saving does it too, which is the point of this being a function rather
 * than three lines inside the picker's click handler. A name typed and not
 * added looks added: it is sitting there in the field, on a screen whose
 * next button says "Save & start reading". Dropping it on save is the app
 * discarding something the reader can see they typed, and the only
 * explanation available — that chips are committed and fields are not — is
 * one nobody should have to learn from losing a tag.
 *
 * Three outcomes, in the order they are checked:
 *
 * - nothing typed: the selection is handed back untouched, so a save with an
 *   empty field is not a save that fails on an empty tag name.
 * - a name that names a tag which already exists: that tag is selected,
 *   rather than a second one made. Every picker also checks this against the
 *   list it was handed, but that list is a render old — a second device, or
 *   a second tab, is enough to make it wrong.
 * - anything else: a new name, unless an equal one is already pending.
 *
 * A name that will not do — blank past trimming is not reachable here, but
 * too long is — comes back as an error rather than being silently dropped,
 * so the save it was flushed by can stop and say so.
 */
export function commitDraftTag(
  tags: TagOption[],
  selection: TagSelection,
  draft: string,
): { ok: true; selection: TagSelection } | { ok: false; error: string } {
  const name = normalizeTagName(draft);
  if (!name) return { ok: true, selection };

  const problem = validateTagName(name);
  if (problem) return { ok: false, error: problem };

  const existing = tags.find((tag) => normalizeTagName(tag.name) === name);
  if (existing) {
    const already = selection.tagIds.includes(existing.id);
    return {
      ok: true,
      selection: already
        ? selection
        : { ...selection, tagIds: [...selection.tagIds, existing.id] },
    };
  }

  if (selection.newTagNames.some((n) => normalizeTagName(n) === name)) {
    return { ok: true, selection };
  }

  return {
    ok: true,
    selection: { ...selection, newTagNames: [...selection.newTagNames, name] },
  };
}
