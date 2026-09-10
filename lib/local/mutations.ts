import { resolveCreate, type CreateResolution } from "@/lib/highlight-write";
import { openLocalDb, type LocalHighlight } from "./db";
import { enqueue, type PendingWrite } from "./outbox";

// Changing what this device holds, and remembering to tell the server.
//
// Both halves happen here so no call site can do one without the other. A
// write applied locally and not queued is a highlight that exists only on
// this phone; a write queued and not applied is one the reader cannot see
// until the network comes back, which is the behaviour offline support
// exists to end.

async function applyAndQueue(userId: string, write: PendingWrite): Promise<void> {
  await applyLocally(userId, write);
  await enqueue(userId, write);
}

async function applyLocally(userId: string, write: PendingWrite): Promise<void> {
  const db = openLocalDb(userId);

  switch (write.kind) {
    case "highlight.create":
      await db.highlights.put(write.highlight);
      return;
    case "highlight.note":
      await db.highlights.update(write.highlightId, { note: write.note });
      return;
    case "highlight.delete":
      await db.highlights.delete(write.highlightId);
      return;
    case "item.progress":
      await db.items.update(write.itemId, { progress: write.progress });
      return;
    case "reading.session":
      // Nothing local to change: a sitting is evidence for the reading-speed
      // estimate, which is computed on the server from every sitting the
      // account has. Queued so it survives the trip; not applied, because
      // there is nothing here it would change.
      return;
  }
}

/**
 * Saves a highlight this device made, and answers the same question the
 * server would have.
 *
 * The decision runs against the local rows through the very table the Server
 * Action uses (lib/highlight-write.ts), so a reader offline is told the same
 * thing a reader online is: whether this gesture made a highlight, repeated
 * one, or landed on a passage that was already marked. Undo depends on that
 * answer, and it cannot wait for a network to give it.
 */
export async function createHighlightLocally(
  userId: string,
  itemId: string,
  highlight: LocalHighlight,
): Promise<CreateResolution> {
  const db = openLocalDb(userId);
  const span = {
    startOffset: highlight.startOffset,
    endOffset: highlight.endOffset,
  };

  const [storedUnderSameId, spanHolder] = await Promise.all([
    db.highlights.get(highlight.id),
    db.highlights
      .where("itemId")
      .equals(itemId)
      .filter(
        (h) =>
          h.startOffset === span.startOffset && h.endOffset === span.endOffset,
      )
      .first(),
  ]);

  const resolution = resolveCreate({
    requestedId: highlight.id,
    span,
    storedUnderSameId: storedUnderSameId
      ? {
          startOffset: storedUnderSameId.startOffset,
          endOffset: storedUnderSameId.endOffset,
        }
      : null,
    spanHolderId: spanHolder?.id ?? null,
  });

  if (resolution.outcome !== "created") return resolution;

  await applyAndQueue(userId, { kind: "highlight.create", itemId, highlight });
  return resolution;
}

export async function updateNoteLocally(
  userId: string,
  itemId: string,
  highlightId: string,
  note: string | null,
): Promise<void> {
  await applyAndQueue(userId, {
    kind: "highlight.note",
    itemId,
    highlightId,
    note,
  });
}

export async function deleteHighlightLocally(
  userId: string,
  itemId: string,
  highlightId: string,
): Promise<void> {
  await applyAndQueue(userId, {
    kind: "highlight.delete",
    itemId,
    highlightId,
  });
}

export async function updateProgressLocally(
  userId: string,
  itemId: string,
  progress: number,
): Promise<void> {
  await applyAndQueue(userId, { kind: "item.progress", itemId, progress });
}

export async function recordSessionLocally(
  userId: string,
  session: {
    id: string;
    itemId: string;
    fractionCovered: number;
    activeMs: number;
  },
): Promise<void> {
  await applyAndQueue(userId, { kind: "reading.session", ...session });
}
