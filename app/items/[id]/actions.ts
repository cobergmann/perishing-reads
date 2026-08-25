"use server";

import { revalidatePath } from "next/cache";
import { clamp } from "@/lib/clamp";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";

// Both writes below reach a highlight by id alone, so ownership has to be
// established through its item before either of them touches it.
async function requireOwnedHighlight(highlightId: string) {
  const userId = await requireUserId();
  const highlight = await prisma.highlight.findFirst({
    where: { id: highlightId, item: { userId } },
    select: { itemId: true },
  });
  if (!highlight) throw new Error("Highlight not found.");
  return highlight;
}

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
  const highlight = await requireOwnedHighlight(data.highlightId);

  await prisma.highlight.update({
    where: { id: data.highlightId },
    data: { note: data.note },
  });
  revalidatePath(`/items/${highlight.itemId}`);
  revalidatePath("/highlights");
}

export async function deleteHighlight(data: { highlightId: string }) {
  const highlight = await requireOwnedHighlight(data.highlightId);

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

// An upper bound on a single flush, well past the reader's own flush
// interval. Anything larger is a clock jump or a tampered payload, not a
// sitting, and would drag the mean down for good.
const MAX_SESSION_MS = 2 * 60 * 60 * 1000;

/**
 * Records one stretch of reading as raw evidence for the reading-speed
 * estimate. Only structural validation happens here — samples too short or
 * too fast to be real reading are filtered when the estimate is computed
 * (see lib/reading-speed.ts), so those thresholds can be retuned later
 * without having discarded the data they would have been tuned against.
 *
 * `words` is recomputed from the fraction of the item covered rather than
 * trusted from the client, so a bad payload cannot claim more words than
 * the item contains.
 */
export async function recordReadingSession(data: {
  itemId: string;
  fractionCovered: number;
  activeMs: number;
}) {
  const userId = await requireUserId();

  if (!Number.isFinite(data.fractionCovered) || !Number.isFinite(data.activeMs)) {
    return;
  }
  const fraction = clamp(data.fractionCovered, 0, 1);
  const activeMs = Math.round(clamp(data.activeMs, 0, MAX_SESSION_MS));
  if (fraction <= 0 || activeMs <= 0) return;

  const item = await prisma.item.findFirst({
    where: { id: data.itemId, userId },
    select: { wordCount: true },
  });
  if (!item || item.wordCount <= 0) return;

  const words = Math.round(item.wordCount * fraction);
  if (words <= 0) return;

  // No revalidatePath: the estimate moves slowly and every page that shows
  // it is already dynamic, so busting the router cache mid-read would only
  // buy a re-render the reader did not ask for.
  await prisma.readingSession.create({
    data: { userId, itemId: data.itemId, words, activeMs },
  });
}
