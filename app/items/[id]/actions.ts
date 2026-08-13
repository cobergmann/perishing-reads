"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function createHighlight(data: {
  itemId: string;
  text: string;
  startOffset: number;
  endOffset: number;
  note: string | null;
}) {
  const item = await prisma.item.findUnique({
    where: { id: data.itemId },
    select: { content: true },
  });
  if (!item) throw new Error("Item not found.");
  if (
    data.startOffset < 0 ||
    data.endOffset > item.content.length ||
    data.startOffset >= data.endOffset
  ) {
    throw new Error("Invalid selection.");
  }

  await prisma.highlight.create({
    data: {
      itemId: data.itemId,
      text: data.text,
      startOffset: data.startOffset,
      endOffset: data.endOffset,
      note: data.note,
    },
  });

  revalidatePath(`/items/${data.itemId}`);
  revalidatePath("/highlights");
  revalidatePath("/");
}

export async function updateHighlightNote(data: {
  highlightId: string;
  note: string | null;
}) {
  const highlight = await prisma.highlight.update({
    where: { id: data.highlightId },
    data: { note: data.note },
  });
  revalidatePath(`/items/${highlight.itemId}`);
  revalidatePath("/highlights");
}

export async function deleteHighlight(data: { highlightId: string }) {
  const highlight = await prisma.highlight.delete({
    where: { id: data.highlightId },
  });
  revalidatePath(`/items/${highlight.itemId}`);
  revalidatePath("/highlights");
  revalidatePath("/");
}

export async function updateProgress(data: { itemId: string; progress: number }) {
  const progress = Math.max(0, Math.min(100, Math.round(data.progress)));
  await prisma.item.update({
    where: { id: data.itemId },
    data: { progress },
  });
  revalidatePath("/");
}

export async function resetProgress(data: { itemId: string }) {
  await prisma.item.update({
    where: { id: data.itemId },
    data: { progress: 0 },
  });
  revalidatePath("/");
  revalidatePath(`/items/${data.itemId}`);
}
