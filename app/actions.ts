"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";
import { deletePdfObject } from "@/lib/storage";
import { resolveTagIds } from "@/lib/tag-write";

export async function deleteItem(data: { itemId: string }) {
  const userId = await requireUserId();

  // A PDF item owns a file in the storage bucket. Deleting only the row
  // would leave that file behind with nothing referencing it — invisible to
  // the user but billed forever.
  const item = await prisma.item.findFirst({
    where: { id: data.itemId, userId },
    select: { storagePath: true },
  });

  await prisma.item.deleteMany({ where: { id: data.itemId, userId } });

  if (item?.storagePath) {
    // Best effort: the row is already gone, so a storage hiccup shouldn't
    // surface as a failed delete.
    try {
      await deletePdfObject(item.storagePath);
    } catch {
      // Leaves an orphaned object; not worth failing the user's delete over.
    }
  }

  revalidatePath("/");
  revalidatePath("/highlights");
}

/**
 * Replaces the tags on one item with exactly the set given.
 *
 * A whole set rather than an add and a remove: the menu sends what the item
 * should carry, so two clicks arriving out of order still settle on the last
 * one sent rather than on whichever landed second. `set` does the same thing
 * to the join table in one statement.
 *
 * Returns the tags as they now stand, spelling included, so the menu can
 * show a tag it has only ever seen as a typed name — and can correct itself
 * when the name it sent turned out to belong to a tag that already existed.
 */
export async function setItemTags(data: {
  itemId: string;
  tagIds: string[];
  newTagNames: string[];
}) {
  const userId = await requireUserId();

  // Scoped to the caller: without this, anyone could retag anyone's item.
  const owned = await prisma.item.findFirst({
    where: { id: data.itemId, userId },
    select: { id: true },
  });
  if (!owned) throw new Error("Not your article.");

  const tagIds = await resolveTagIds(userId, data.tagIds, data.newTagNames);

  const item = await prisma.item.update({
    where: { id: data.itemId },
    data: { tags: { set: tagIds.map((id) => ({ id })) } },
    select: { tags: { select: { id: true, name: true } } },
  });

  revalidatePath("/");
  return item.tags;
}
