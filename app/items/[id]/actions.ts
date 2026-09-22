"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";
import {
  isValidSpan,
  resolveCreate,
  type CreateResolution,
  type Span,
} from "@/lib/highlight-write";

// P2002 is Prisma's "unique constraint failed", whichever constraint it was.
function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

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

/**
 * Saves a highlight the reader has just made.
 *
 * The id comes from the client, which is what makes this safe to send twice.
 * A write whose response was lost — a tab closed mid-flight today, a queue
 * flushed after a spell offline later — is retried carrying the same id, and
 * the second attempt finds its own row already there rather than making a
 * second one.
 *
 * The caller is told which of those happened, because it changes what the
 * reader is offered next: see resolveCreate in lib/highlight-write.ts.
 */
export async function createHighlight(data: {
  id: string;
  itemId: string;
  text: string;
  startOffset: number;
  endOffset: number;
  note: string | null;
}): Promise<CreateResolution> {
  const userId = await requireUserId();
  const item = await prisma.item.findFirst({
    where: { id: data.itemId, userId },
    select: { content: true },
  });
  if (!item) throw new Error("Item not found.");

  const span = { startOffset: data.startOffset, endOffset: data.endOffset };
  if (!isValidSpan(span, item.content.length)) {
    throw new Error("Invalid selection.");
  }

  const resolution = await resolveAgainstStore(userId, data.id, data.itemId, span);
  if (resolution.outcome !== "created") return resolution;

  try {
    await prisma.highlight.create({
      data: {
        id: data.id,
        itemId: data.itemId,
        text: data.text,
        startOffset: data.startOffset,
        endOffset: data.endOffset,
        note: data.note,
      },
      select: { id: true },
    });
  } catch (error) {
    // Two sends of the same passage can both get past the reads above before
    // either of them writes. The unique index is what stops the second one,
    // and asking the store again now that it has settled turns the loss into
    // the same answer a slower request would have got.
    if (isUniqueViolation(error)) {
      return resolveAgainstStore(userId, data.id, data.itemId, span);
    }
    throw error;
  }

  revalidatePath(`/items/${data.itemId}`);
  revalidatePath("/highlights");
  revalidatePath("/");

  return { outcome: "created", id: data.id };
}

// The two rows that can stand in the way of a create, read together and
// handed to the decision table. Ownership is established through the item,
// so a highlight stored under this id by another account is invisible here
// and the create that follows fails on the primary key instead.
async function resolveAgainstStore(
  userId: string,
  requestedId: string,
  itemId: string,
  span: Span,
): Promise<CreateResolution> {
  const [storedUnderSameId, spanHolder] = await Promise.all([
    prisma.highlight.findFirst({
      where: { id: requestedId, item: { userId } },
      select: { startOffset: true, endOffset: true },
    }),
    prisma.highlight.findFirst({
      where: { itemId, ...span },
      select: { id: true },
    }),
  ]);

  return resolveCreate({
    requestedId,
    span,
    storedUnderSameId,
    spanHolderId: spanHolder?.id ?? null,
  });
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

/**
 * Saves how far through an item the reader has got, and when.
 *
 * `readAt` is the device's clock at the moment the reading happened, which
 * matters because this write can arrive long after it: a session read on a
 * train goes into the queue and lands when the connection does. Stamping it
 * with the server's clock would file yesterday's reading as today's and sort
 * the library by when the network came back.
 *
 * It is a claim from a browser, so it is treated as one — a clock running
 * fast would otherwise pin an item to the top of "recently read" for as long
 * as it was wrong. Anything in the future is taken as now, and anything
 * missing (a write queued before this argument existed) likewise.
 */
export async function updateProgress(data: {
  itemId: string;
  progress: number;
  readAt?: number;
}) {
  const userId = await requireUserId();
  const progress = Math.max(0, Math.min(100, Math.round(data.progress)));
  const now = Date.now();
  const claimed = data.readAt;
  const lastReadAt = new Date(
    claimed !== undefined && Number.isFinite(claimed) && claimed <= now
      ? claimed
      : now,
  );

  await prisma.item.updateMany({
    where: { id: data.itemId, userId },
    data: { progress, lastReadAt },
  });
  revalidatePath("/");
}

/**
 * Puts an item back to unread — and takes its reading date with it.
 *
 * Keeping the date would leave an item the reader has explicitly declared
 * unstarted sitting at the top of "recently read", above things they are
 * actually in the middle of. Reset means this reading did not happen.
 */
export async function resetProgress(data: { itemId: string }) {
  const userId = await requireUserId();
  await prisma.item.updateMany({
    where: { id: data.itemId, userId },
    data: { progress: 0, lastReadAt: null },
  });
  revalidatePath("/");
  revalidatePath(`/items/${data.itemId}`);
}
