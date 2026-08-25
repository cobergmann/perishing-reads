import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { estimateReadingSpeed, type ReadingSpeed } from "@/lib/reading-speed";

// Enough history for the estimate to settle, capped so a heavy reader's
// query does not grow without bound. Newest first, so the number tracks
// how the reader reads now rather than how they read a year ago.
const SAMPLE_WINDOW = 100;

// Cached per render pass: the library page asks once for a list of any
// length, and the reader page and the account page each ask once too.
export const getReadingSpeed = cache(
  async (userId: string): Promise<ReadingSpeed> => {
    const sessions = await prisma.readingSession.findMany({
      where: { userId },
      select: { words: true, activeMs: true },
      orderBy: { createdAt: "desc" },
      take: SAMPLE_WINDOW,
    });
    return estimateReadingSpeed(sessions);
  },
);
