import { prisma } from "@/lib/prisma";
import { dedupeTagNames, validateTagName } from "@/lib/tags";

/**
 * Turns what a picker sends — ids of tags that exist, names of tags that do
 * not — into the ids to put on an item.
 *
 * Ids arrive from the browser, so they are re-read scoped to the caller
 * rather than trusted: without that, a crafted id would attach someone
 * else's tag to this item and put this item into their filtered library.
 * Unknown ids are dropped rather than raising, since the only way to hold
 * one is to have had a tag deleted under you mid-screen, and failing the
 * whole write over that would be the wrong trade.
 *
 * A name that turns out to already exist resolves to that tag. Every picker
 * checks this too, but it checks against the list it was handed, which is a
 * render old — a second device, or a second tab, is enough to make it wrong,
 * and the unique index would then reject the write.
 */
export async function resolveTagIds(
  userId: string,
  tagIds: string[],
  newTagNames: string[],
): Promise<string[]> {
  const existing =
    tagIds.length > 0
      ? await prisma.tag.findMany({
          where: { userId, id: { in: [...new Set(tagIds)] } },
          select: { id: true },
        })
      : [];

  const names = dedupeTagNames(newTagNames);
  for (const name of names) {
    const problem = validateTagName(name);
    if (problem) throw new Error(problem);
  }

  // `dedupeTagNames` has already put each name in the one form a tag name
  // takes, so there is nothing left to normalise here and no second spelling
  // for an upsert to have to choose between.
  const created = await Promise.all(
    names.map((name) =>
      prisma.tag.upsert({
        where: { userId_name: { userId, name } },
        update: {},
        create: { userId, name },
        select: { id: true },
      }),
    ),
  );

  return [...new Set([...existing, ...created].map((tag) => tag.id))];
}
