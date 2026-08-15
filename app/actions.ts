"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";

export async function deleteItem(data: { itemId: string }) {
  const userId = await requireUserId();
  await prisma.item.deleteMany({ where: { id: data.itemId, userId } });
  revalidatePath("/");
  revalidatePath("/highlights");
}
