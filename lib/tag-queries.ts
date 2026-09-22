import { prisma } from "@/lib/prisma";
import { sortTagsByRecency, type TagOption } from "@/lib/tags";

/**
 * The tags a reader can put on something, in the order the picker offers
 * them.
 *
 * "Last used" is the newest `createdAt` among the items carrying the tag,
 * which is the moment the reader last reached for it — there is no separate
 * column for it, and one would only be another thing to keep in step with
 * the join table. One item is fetched per tag rather than a count, since the
 * ordering needs the date and nothing needs the number yet.
 *
 * Archived tags are left out here. Nothing archives one yet — that is a
 * later change — but the pickers are written from the start to ask for the
 * live ones, so archiving becomes a write rather than a hunt for every list
 * that would need to learn about it.
 */
export async function liveTagsForUser(userId: string): Promise<TagOption[]> {
  const tags = await prisma.tag.findMany({
    where: { userId, archivedAt: null },
    select: {
      id: true,
      name: true,
      createdAt: true,
      items: {
        select: { createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  return sortTagsByRecency(
    tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      createdAt: tag.createdAt.getTime(),
      lastUsedAt: tag.items[0]?.createdAt.getTime() ?? null,
    })),
  );
}
