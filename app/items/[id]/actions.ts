"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";

export async function createHighlight(data: {
  itemId: string;
  text: string;
  startOffset: number;
  endOffset: number;
  note: string | null;
}) {
  const userId = await requireUserId();
  const item = await prisma.item.findFirst({
    where: { id: data.itemId, userId },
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

  // Highlighting the same span twice makes the same highlight, not a second
  // one. Two identical rows are indistinguishable in the highlights list and
  // share a single <mark> in the reader, so the passage would have to be
  // deleted twice to be rid of it — with the first delete looking like it
  // did nothing. Hand back the one that is already there instead.
  const duplicate = await prisma.highlight.findFirst({
    where: {
      itemId: data.itemId,
      startOffset: data.startOffset,
      endOffset: data.endOffset,
    },
    select: { id: true },
  });
  if (duplicate) return { id: duplicate.id, existing: true };

  const created = await prisma.highlight.create({
    data: {
      itemId: data.itemId,
      text: data.text,
      startOffset: data.startOffset,
      endOffset: data.endOffset,
      note: data.note,
    },
    select: { id: true },
  });

  revalidatePath(`/items/${data.itemId}`);
  revalidatePath("/highlights");
  revalidatePath("/");

  return { id: created.id, existing: false };
}

export async function updateHighlightNote(data: {
  highlightId: string;
  note: string | null;
}) {
  const userId = await requireUserId();
  const highlight = await prisma.highlight.findFirst({
    where: { id: data.highlightId, item: { userId } },
    select: { itemId: true },
  });
  if (!highlight) throw new Error("Highlight not found.");

  await prisma.highlight.update({
    where: { id: data.highlightId },
    data: { note: data.note },
  });
  revalidatePath(`/items/${highlight.itemId}`);
  revalidatePath("/highlights");
}

export async function deleteHighlight(data: { highlightId: string }) {
  const userId = await requireUserId();
  const highlight = await prisma.highlight.findFirst({
    where: { id: data.highlightId, item: { userId } },
    select: { itemId: true },
  });
  if (!highlight) throw new Error("Highlight not found.");

  await prisma.highlight.delete({ where: { id: data.highlightId } });
  revalidatePath(`/items/${highlight.itemId}`);
  revalidatePath("/highlights");
  revalidatePath("/");
}

export async function updateProgress(data: { itemId: string; progress: number }) {
  const userId = await requireUserId();
  const progress = Math.max(0, Math.min(100, Math.round(data.progress)));
  await prisma.item.updateMany({
    where: { id: data.itemId, userId },
    data: { progress },
  });
  revalidatePath("/");
}

export async function resetProgress(data: { itemId: string }) {
  const userId = await requireUserId();
  await prisma.item.updateMany({
    where: { id: data.itemId, userId },
    data: { progress: 0 },
  });
  revalidatePath("/");
  revalidatePath(`/items/${data.itemId}`);
}
