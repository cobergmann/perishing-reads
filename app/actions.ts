"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function deleteItem(data: { itemId: string }) {
  await prisma.item.delete({ where: { id: data.itemId } });
  revalidatePath("/");
  revalidatePath("/highlights");
}
