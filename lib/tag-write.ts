import { prisma } from "@/lib/prisma";
import { dedupeTagNames, normalizeTagName, validateTagName } from "@/lib/tags";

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

  const created = await Promise.all(
    names.map((name) =>
      prisma.tag.upsert({
        where: { userId_nameLower: { userId, nameLower: normalizeTagName(name) } },
        // An existing tag keeps the spelling it was created with. A reader
        // typing "robotics" over a tag they made as "Robotics" meant to reach
        // for it, not to rename it — renaming belongs in tag management.
        update: {},
        create: { userId, name, nameLower: normalizeTagName(name) },
        select: { id: true },
      }),
    ),
  );

  return [...new Set([...existing, ...created].map((tag) => tag.id))];
}
