import { prisma } from "@/lib/prisma";
import { sortTagsByRecency, type TagOption } from "@/lib/tags";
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
