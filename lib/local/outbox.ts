import { newId } from "@/lib/id";
import { openLocalDb, type LocalHighlight, type OutboxEntry } from "./db";
import { announceOutboxChange } from "./outbox-events";

// The queue of writes the server has not accepted yet.
//
// Everything the reader changes goes in here, connection or not. Branching on
// connectivity at each call site would mean two paths through every write and
// a guess, at the moment of writing, about whether the network is really
// there — and "really there" is not knowable in advance. One path is easier
// to be right about, and replaying a write that already landed is safe: they
// all carry client-minted ids, which is what PR #45's upserts were for.

export type PendingWrite =
  | { kind: "highlight.create"; itemId: string; highlight: LocalHighlight }
  | {
      kind: "highlight.note";
      itemId: string;
      highlightId: string;
      note: string | null;
    }
  | { kind: "highlight.delete"; itemId: string; highlightId: string }
  | {
      kind: "item.progress";
      itemId: string;
      progress: number;
      /**
       * This device's clock when the reading happened, carried so the server
       * files it under then rather than under whenever the queue drained.
       * Optional: entries queued before it existed simply arrive without one.
       */
      readAt?: number;
    };

/**
 * The key under which a write supersedes an earlier one, or null if it
 * accumulates instead.
 *
 * Progress and a note are statements of what something is now, so only the
 * last one matters and the ones before it are noise — a reader scrolling an
 * article for twenty minutes offline would otherwise arrive with hundreds of
 * progress writes to replay in order to land on the number the last one
 * already carries.
 *
 * A highlight made or deleted is a thing that happened. Those accumulate:
 * collapsing them would lose them.
 */
export function dedupeKeyFor(write: PendingWrite): string | undefined {
  switch (write.kind) {
    case "item.progress":
      return `item.progress:${write.itemId}`;
    case "highlight.note":
      return `highlight.note:${write.highlightId}`;
    default:
      return undefined;
  }
}

/**
 * Adds a write to the queue, replacing whatever it supersedes.
 *
 * The replacement keeps the *original* position in the queue rather than
 * moving to the back: the write was made at that point in the sequence, and
 * a progress update that jumped ahead of a highlight made before it would
 * arrive out of order for no reason.
 */
export async function enqueue(
  userId: string,
  write: PendingWrite,
  now: number = Date.now(),
): Promise<OutboxEntry> {
  const db = openLocalDb(userId);
  const dedupeKey = dedupeKeyFor(write);

  const entry = await db.transaction("rw", db.outbox, async () => {
    let createdAt = now;
    let id = newId();
    // One past whatever is furthest along, read inside the transaction so two
    // writes cannot be handed the same place in the queue.
    let seq = ((await db.outbox.orderBy("seq").last())?.seq ?? 0) + 1;

    if (dedupeKey) {
      const existing = await db.outbox.where("dedupeKey").equals(dedupeKey).first();
      if (existing) {
        id = existing.id;
        createdAt = existing.createdAt;
        seq = existing.seq;
      }
    }

    const entry: OutboxEntry = {
      id,
      seq,
      kind: write.kind,
      payload: write,
      createdAt,
      attempts: 0,
      ...(dedupeKey ? { dedupeKey } : {}),
    };
    await db.outbox.put(entry);
    return entry;
  });

  // Announced after the transaction, not inside it: whoever is listening
  // drains the queue, and draining it reads the queue back. Saying so while
  // the write that caused it is still uncommitted would have the drain miss
  // the very write it was told about.
  announceOutboxChange();
  return entry;
}

/**
 * Everything waiting, in the order it was made — which is the order it has to
 * be sent in. A delete arriving before the create it undoes would leave the
 * highlight the reader removed sitting on the server.
 */
export async function pending(userId: string): Promise<OutboxEntry[]> {
  const db = openLocalDb(userId);
  return db.outbox.orderBy("seq").toArray();
}

export async function pendingCount(userId: string): Promise<number> {
  return openLocalDb(userId).outbox.count();
}

/** Accepted by the server, so it is no longer owed. */
export async function settle(userId: string, entryId: string): Promise<void> {
  await openLocalDb(userId).outbox.delete(entryId);
}

/**
 * The server refused this one for a reason sending it again will not fix — an
 * article deleted from another device, a payload it will never accept.
 *
 * Counted rather than dropped on the first refusal, because "the server said
 * no" and "something went wrong on the way there" are not always
 * distinguishable from here, and dropping a reader's highlight on an
 * ambiguity is the worse mistake.
 */
export const MAX_ATTEMPTS = 5;

export async function recordFailure(
  userId: string,
  entryId: string,
): Promise<{ givenUp: boolean }> {
  const db = openLocalDb(userId);
  return db.transaction("rw", db.outbox, async () => {
    const entry = await db.outbox.get(entryId);
    if (!entry) return { givenUp: false };
    const attempts = entry.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await db.outbox.delete(entryId);
      return { givenUp: true };
    }
    await db.outbox.update(entryId, { attempts });
    return { givenUp: false };
  });
}
