"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";
import { deletePdfObject } from "@/lib/storage";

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
