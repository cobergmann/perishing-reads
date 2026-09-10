import {
  createHighlight,
  deleteHighlight,
  recordReadingSession,
  updateHighlightNote,
  updateProgress,
} from "@/app/items/[id]/actions";
import type { OutboxEntry } from "@/lib/local/db";
import { pending, recordFailure, settle, type PendingWrite } from "@/lib/local/outbox";

// Handing the queue to the server, oldest first.

/**
 * How long one write may take before the drain gives up on this round.
 *
 * Not a safety net — a necessity. experimental.useOffline deliberately does
 * not let a Server Action fail when the network is down: it holds the call
 * pending and retries it when the connection returns. That is right for a
 * form the reader is watching and wrong here, where an un-resolving call
 * would stall the whole queue behind it for as long as the tab was open,
 * with nothing on screen to say so.
 *
 * A timeout is not a failure. The write stays queued, unpenalised, and goes
 * out again next time.
 */
const WRITE_TIMEOUT_MS = 10_000;

const TIMED_OUT = Symbol("timed-out");

async function withTimeout<T>(work: Promise<T>): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), WRITE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function send(write: PendingWrite): Promise<void> {
  switch (write.kind) {
    case "highlight.create":
      await createHighlight({
        id: write.highlight.id,
        itemId: write.itemId,
        text: write.highlight.text,
        startOffset: write.highlight.startOffset,
        endOffset: write.highlight.endOffset,
        note: write.highlight.note,
      });
      return;
    case "highlight.note":
      await updateHighlightNote({
        highlightId: write.highlightId,
        note: write.note,
      });
      return;
    case "highlight.delete":
      await deleteHighlight({ highlightId: write.highlightId });
      return;
    case "item.progress":
      await updateProgress({ itemId: write.itemId, progress: write.progress });
      return;
    case "reading.session":
      await recordReadingSession({
        id: write.id,
        itemId: write.itemId,
        fractionCovered: write.fractionCovered,
        activeMs: write.activeMs,
      });
      return;
  }
}

export type FlushResult = {
  /** Writes the server accepted this round. */
  sent: number;
  /** Writes still owed when the drain stopped. */
  remaining: number;
  /** Writes given up on for good, after being refused too many times. */
  abandoned: number;
};

/**
 * Sends everything queued, in the order it was made.
 *
 * Order matters and is not an optimisation: a highlight deleted offline is a
 * delete queued behind the create that made it, and arriving the other way
 * round would leave the highlight the reader removed sitting on the server.
 * So the drain stops at the first write that does not land rather than
 * skipping past it.
 */
export async function flushOutbox(userId: string): Promise<FlushResult> {
  // Nothing is attempted with the radio off. Every call would be held pending
  // by the framework, and the only thing gained would be a queue of timeouts.
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { sent: 0, remaining: await countPending(userId), abandoned: 0 };
  }

  const queue = await pending(userId);
  let sent = 0;
  let abandoned = 0;

  for (const entry of queue) {
    const outcome = await attempt(userId, entry);
    if (outcome === "sent") {
      sent += 1;
      continue;
    }
    if (outcome === "abandoned") {
      abandoned += 1;
      continue;
    }
    // Stopped: whatever is wrong is likely to be wrong for the next one too,
    // and the ones behind this write cannot be sent before it in any case.
    break;
  }

  return { sent, remaining: await countPending(userId), abandoned };
}

async function attempt(
  userId: string,
  entry: OutboxEntry,
): Promise<"sent" | "abandoned" | "stopped"> {
  let result: unknown;
  try {
    result = await withTimeout(send(entry.payload as PendingWrite));
  } catch {
    // The server was reached and refused, or something in between broke. The
    // write is not dropped on one refusal — see MAX_ATTEMPTS.
    const { givenUp } = await recordFailure(userId, entry.id);
    return givenUp ? "abandoned" : "stopped";
  }

  if (result === TIMED_OUT) return "stopped";

  await settle(userId, entry.id);
  return "sent";
}

async function countPending(userId: string): Promise<number> {
  return (await pending(userId)).length;
}
