"use server";

import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";
import { getReadingSpeed } from "@/lib/reading-stats";
import type { ReadingSpeed } from "@/lib/reading-speed";
import { createPdfReadUrl } from "@/lib/storage";
import type { LocalHighlight, LocalItem } from "@/lib/local/db";

// Everything the reader needs to render one item, in one round trip.
//
// This used to be the reader page's own query, and the page rendered the
// result on the server. It is a payload now because the reader renders
// itself: the page it sits in has to be free of anything belonging to an
// account before a service worker is allowed to cache it, and an account's
// article is exactly that (see lib/sw.ts).
//
// The shapes are the local store's, deliberately — what comes back is what
// gets written, so there is no second mapping to keep in step with this one.

export type ReaderPayload = {
  item: LocalItem;
  highlights: LocalHighlight[];
  speed: ReadingSpeed;
};

/**
 * Returns null when the item is not this account's, or does not exist.
 *
 * Deliberately not notFound(): that throws, and from a Server Action the
 * throw reaches the client as a rejected promise indistinguishable from the
 * network having failed. The reader has to tell those apart — one means show
 * a not-found page, the other means keep showing the copy already on screen —
 * so the answer is a value, and only a genuine failure is an exception.
 */
export async function getReaderPayload(
  itemId: string,
): Promise<ReaderPayload | null> {
  const userId = await requireUserId();

  const item = await prisma.item.findFirst({
    where: { id: itemId, userId },
    include: {
      authors: true,
      highlights: { orderBy: { startOffset: "asc" } },
    },
  });

  if (!item) return null;

  const speed = await getReadingSpeed(userId);

  return {
    item: {
      id: item.id,
      title: item.title,
      authors: item.authors.map((a) => a.name),
      source: item.source,
      sourceUrl: item.sourceUrl,
      content: item.content,
      formatting: item.formatting,
      progress: item.progress,
      wordCount: item.wordCount,
      pageCount: item.pageCount,
      storagePath: item.storagePath,
      syncedAt: Date.now(),
      // The server has no idea what this device chose to keep, so it says
      // nothing; saveItem preserves whatever was already stored.
      downloadedAt: null,
    },
    highlights: item.highlights.map((h) => ({
      id: h.id,
      itemId: h.itemId,
      text: h.text,
      startOffset: h.startOffset,
      endOffset: h.endOffset,
      note: h.note,
      // Stored as a number: IndexedDB can hold a Date, but everything
      // reading this only ever compares or sorts, and a number does that
      // without a revived-object step on the way out.
      createdAt: h.createdAt.getTime(),
    })),
    speed,
  };
}

/**
 * A URL pdf.js can fetch this item's file from.
 *
 * Separate from the payload because it expires — an hour, per
 * createPdfReadUrl — so it cannot be stored alongside content that is meant
 * to outlive the session. PDFs are not available offline for that reason
 * among others; this call is what makes them work online, and it is the only
 * part of the reader that still needs a network every time.
 */
export async function getPdfUrl(itemId: string): Promise<string> {
  const userId = await requireUserId();
  const item = await prisma.item.findFirst({
    where: { id: itemId, userId },
    select: { storagePath: true },
  });
  if (!item?.storagePath) throw new Error("No stored file for this item.");
  return createPdfReadUrl(item.storagePath);
}
