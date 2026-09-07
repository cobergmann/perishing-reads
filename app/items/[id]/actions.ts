"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { clamp } from "@/lib/clamp";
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
  id: string;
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

  // A sitting the sampler handed back after a failed send comes round again
  // under the id it already had, carrying at least as much time and ground as
  // the attempt that failed (see ReadingSampler.take). So a repeat is not
  // ignored: it replaces. That is what keeps a send whose response was lost
  // from being counted twice — which, before ids, is exactly what putBack()
  // caused, quietly making the reader look faster than they are.
  const stored = await prisma.readingSession.findUnique({
    where: { id: data.id },
    select: { userId: true },
  });
  if (stored && stored.userId !== userId) return;

  // No revalidatePath: the estimate moves slowly and every page that shows
  // it is already dynamic, so busting the router cache mid-read would only
  // buy a re-render the reader did not ask for.
  await prisma.readingSession.upsert({
    where: { id: data.id },
    create: { id: data.id, userId, itemId: data.itemId, words, activeMs },
    update: { words, activeMs },
  });
}
