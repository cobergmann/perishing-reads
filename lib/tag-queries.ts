import { prisma } from "@/lib/prisma";
import { mergeSelectedTags, sortTagsByRecency, type TagOption } from "@/lib/tags";
import type { Prisma } from "@prisma/client";

const TAG_FIELDS = {
  id: true,
  name: true,
  createdAt: true,
  items: {
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.TagSelect;

type TagRow = {
  id: string;
  name: string;
  createdAt: Date;
  items: { createdAt: Date }[];
};

/**
 * "Last used" is the newest `createdAt` among the items carrying the tag,
 * which is the moment the reader last reached for it. There is no column for
 * it, and one would only be another thing to keep in step with the join
 * table. One item is fetched per tag rather than a count, since the ordering
 * needs the date and nothing needs the number.
 */
function toOptions(tags: TagRow[]): TagOption[] {
  return sortTagsByRecency(
    tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      createdAt: tag.createdAt.getTime(),
      lastUsedAt: tag.items[0]?.createdAt.getTime() ?? null,
    })),
  );
}

/**
 * The tags a reader can put on something, or filter the library by, in the
 * order they are offered.
 *
 * Archived tags are left out. Nothing archives one yet — that is a later
 * change — but every list asks for the live ones from the start, so
 * archiving becomes a write rather than a hunt for each list that would need
 * to learn about it.
 */
export async function liveTagsForUser(userId: string): Promise<TagOption[]> {
  return toOptions(
    await prisma.tag.findMany({
      where: { userId, archivedAt: null },
      select: TAG_FIELDS,
    }),
  );
}

/**
 * The tags worth offering on `/highlights`: those carried by at least one
 * item that has been highlighted.
 *
 * The library's full list would be wrong here. A tag on nothing but unread
 * articles is a chip that leads to an empty page — a dead end the reader
 * can only back out of, and one this page can rule out for free.
 *
 * Deliberately not narrowed by whatever tags are already selected: the row
 * has to go on offering the tags that could be *added* to the filter, and a
 * list that shrank as it was used would strand the reader on their first
 * choice.
 */
export async function tagsWithHighlightsForUser(
  userId: string,
): Promise<TagOption[]> {
  return toOptions(
    await prisma.tag.findMany({
      where: {
        userId,
        archivedAt: null,
        items: { some: { highlights: { some: {} } } },
      },
      select: TAG_FIELDS,
    }),
  );
}

/**
 * What a filter row should show, given what it would normally offer and what
 * the reader has already picked.
 *
 * Two things can go wrong with ids that arrive in the address, and both used
 * to be silent — the page simply came back narrowed, or empty, with nothing
 * saying why:
 *
 * - the tag exists but is not on offer here (archived, or carried by nothing
 *   highlighted). It still filters, so it is added to the row, marked, and
 *   can be clicked off like any other.
 * - the tag does not exist at all — deleted since the link was made. Nothing
 *   can be shown for it, so it is counted and the page says so.
 */
export async function tagFilterOptions(
  userId: string,
  selectedIds: string[],
  offered: TagOption[],
): Promise<{ options: TagOption[]; unknown: number }> {
  if (selectedIds.length === 0) return { options: offered, unknown: 0 };

  const rows = await prisma.tag.findMany({
    where: { userId, id: { in: selectedIds } },
    select: { ...TAG_FIELDS, archivedAt: true },
  });

  const selected = toOptions(rows).map((tag) => ({
    ...tag,
    archived: rows.find((row) => row.id === tag.id)?.archivedAt != null,
  }));

  return {
    options: mergeSelectedTags(offered, selected),
    unknown: selectedIds.length - rows.length,
  };
}

/**
 * Every tag the reader has, archived ones included, with how many items each
 * carries — what the management screen lists.
 *
 * Archived last, since the point of archiving is to get them out of the way,
 * and within each group the same recency order as everywhere else.
 */
export async function allTagsForUser(userId: string): Promise<
  (TagOption & { itemCount: number })[]
> {
  const rows = await prisma.tag.findMany({
    where: { userId },
    select: {
      ...TAG_FIELDS,
      archivedAt: true,
      _count: { select: { items: true } },
    },
  });

  const counts = new Map(rows.map((row) => [row.id, row._count.items]));
  const archived = new Map(rows.map((row) => [row.id, row.archivedAt != null]));

  const ordered = toOptions(rows).map((tag) => ({
    ...tag,
    archived: archived.get(tag.id) ?? false,
    itemCount: counts.get(tag.id) ?? 0,
  }));

  return [
    ...ordered.filter((tag) => !tag.archived),
    ...ordered.filter((tag) => tag.archived),
  ];
}
