"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";
import { deletePdfObject } from "@/lib/storage";
import { resolveTagIds } from "@/lib/tag-write";
import { displayTagName, normalizeTagName, validateTagName } from "@/lib/tags";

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

/**
 * Every page a tag's name or existence is visible on.
 *
 * Tags are shown on library rows, offered by both filter rows and named on
 * the management screen, so a rename that refreshed only one of them would
 * leave the old name on the others until something else happened to
 * invalidate them.
 */
function revalidateTagSurfaces() {
  revalidatePath("/");
  revalidatePath("/highlights");
  revalidatePath("/account");
}

/** The caller's own tag, or null. Every write below starts here: an id from
 * a browser is a request, not a fact. */
async function ownedTag(userId: string, tagId: string) {
  return prisma.tag.findFirst({
    where: { id: tagId, userId },
    select: { id: true },
  });
}

export type RenameResult = { ok: true } | { ok: false; error: string };

/**
 * Returns its refusals rather than throwing them.
 *
 * A name already taken, or an empty one, is an ordinary thing to type — not a
 * bug. Next.js redacts the message of an error thrown out of a Server Action
 * in a production build and hands the client a generic one instead, so a
 * thrown refusal reads perfectly in `next dev` and says nothing useful to
 * anyone actually using the app. Returned values cross that boundary intact.
 */
export async function renameTag(data: {
  tagId: string;
  name: string;
}): Promise<RenameResult> {
  const userId = await requireUserId();
  // Not an expected error: the UI never offers a tag that is not the
  // caller's, so reaching this means a crafted request rather than a typo.
  if (!(await ownedTag(userId, data.tagId))) throw new Error("Not your tag.");

  const problem = validateTagName(data.name);
  if (problem) return { ok: false, error: problem };

  const name = displayTagName(data.name);
  const nameLower = normalizeTagName(name);

  // Renaming onto a name already taken would mean two tags the reader cannot
  // tell apart, which is what the unique index exists to prevent. Caught here
  // so the answer names the other tag rather than surfacing a constraint.
  const clash = await prisma.tag.findFirst({
    where: { userId, nameLower, NOT: { id: data.tagId } },
    select: { name: true },
  });
  if (clash) {
    return { ok: false, error: `You already have a tag called “${clash.name}”.` };
  }

  await prisma.tag.update({
    where: { id: data.tagId },
    data: { name, nameLower },
  });

  revalidateTagSurfaces();
  return { ok: true };
}

/**
 * Archiving keeps everything and only stops offering the tag: the items go
 * on carrying it, and unarchiving puts it back exactly as it was. That is
 * the whole difference from deleting, and why a finished project can be got
 * out of the way without anyone having to decide whether they still want the
 * record of it.
 */
export async function setTagArchived(data: { tagId: string; archived: boolean }) {
  const userId = await requireUserId();
  if (!(await ownedTag(userId, data.tagId))) throw new Error("Not your tag.");

  await prisma.tag.update({
    where: { id: data.tagId },
    data: { archivedAt: data.archived ? new Date() : null },
  });

  revalidateTagSurfaces();
}

/**
 * Deleting takes the tag off everything carrying it. The items are untouched
 * — only the link goes, which the join table's cascade handles.
 *
 * Kept distinct from archiving on purpose: archive is for a project that has
 * finished, delete is for a tag that should never have existed.
 */
export async function deleteTag(data: { tagId: string }) {
  const userId = await requireUserId();

  // deleteMany rather than delete, so an id that is not the caller's removes
  // nothing rather than throwing about a row they should not know exists.
  await prisma.tag.deleteMany({ where: { id: data.tagId, userId } });

  revalidateTagSurfaces();
}
