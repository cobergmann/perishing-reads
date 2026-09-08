import Dexie from "dexie";
import { UNKNOWN_READING_SPEED, type ReadingSpeed } from "@/lib/reading-speed";
import type { NavIdentity } from "@/app/auth/identity";
import {
  forgetLocalDb,
  localDbName,
  openLocalDb,
  type LocalHighlight,
  type LocalItem,
} from "./db";

// Reading and writing one account's local copy. Everything here takes the
// account it is acting for, so no call site can reach a store without having
// said whose it is.

/**
 * Writes an item and the highlights on it as one unit.
 *
 * The two go together in a transaction because they are read together: an
 * item whose highlights did not make it would render as unhighlighted text,
 * which is not obviously wrong on screen and so would not be noticed. The
 * item's highlights are replaced rather than merged, so a highlight deleted
 * on another device stops existing here too.
 */
export async function saveItem(
  userId: string,
  item: LocalItem,
  highlights: LocalHighlight[],
): Promise<void> {
  const db = openLocalDb(userId);
  await db.transaction("rw", db.items, db.highlights, async () => {
    await db.items.put(item);
    await db.highlights.where("itemId").equals(item.id).delete();
    if (highlights.length > 0) await db.highlights.bulkPut(highlights);
  });
}

export type StoredItem = { item: LocalItem; highlights: LocalHighlight[] };

/** An item and its highlights, or null if this account has no copy. */
export async function readItem(
  userId: string,
  itemId: string,
): Promise<StoredItem | null> {
  const db = openLocalDb(userId);
  const item = await db.items.get(itemId);
  if (!item) return null;

  const highlights = await db.highlights.where("itemId").equals(itemId).toArray();
  // Offsets are the order the reader renders in, and the index is on itemId,
  // so the sort happens here rather than being asked of the database.
  highlights.sort((a, b) => a.startOffset - b.startOffset);
  return { item, highlights };
}

/** Every item this account holds locally, newest sync first. */
export async function listItems(userId: string): Promise<LocalItem[]> {
  const db = openLocalDb(userId);
  const items = await db.items.toArray();
  items.sort((a, b) => b.syncedAt - a.syncedAt);
  return items;
}

/** Drops one item and its highlights, leaving the rest of the account alone. */
export async function removeItem(userId: string, itemId: string): Promise<void> {
  const db = openLocalDb(userId);
  await db.transaction("rw", db.items, db.highlights, async () => {
    await db.items.delete(itemId);
    await db.highlights.where("itemId").equals(itemId).delete();
  });
}

/**
 * Deletes everything this account holds on this device.
 *
 * The whole database goes, rather than its tables being emptied, because
 * that is the difference between the data being gone and the data being
 * unreferenced. It is called when an account stops being the one signed in,
 * which on a shared browser is the moment it matters most.
 *
 * The handle is closed first: deleting a database with a connection still
 * open blocks rather than failing, and would sit there until the tab went
 * away. Dexie.delete is used rather than indexedDB.deleteDatabase because the
 * latter hands back a request, not a promise — awaiting it would return
 * immediately and report success before anything had been deleted.
 */
export async function purgeAccount(userId: string): Promise<void> {
  const name = localDbName(userId);
  openLocalDb(userId).close();
  forgetLocalDb(userId);
  await Dexie.delete(name);
}

// --- account-level state ----------------------------------------------

const READING_SPEED_KEY = "readingSpeed";

/**
 * The reader's measured pace, as the server last computed it.
 *
 * Kept locally so the header can still say how long is left of an article
 * with no network. It is only ever written from a server payload — the
 * sessions it is derived from are not all on this device, so recomputing it
 * here would produce a different, worse number from a fraction of the
 * evidence.
 */
export async function saveReadingSpeed(
  userId: string,
  speed: ReadingSpeed,
): Promise<void> {
  const db = openLocalDb(userId);
  await db.meta.put({ key: READING_SPEED_KEY, value: speed });
}

/** The last known reading speed, or an unconfident one if none is stored. */
export async function readReadingSpeed(userId: string): Promise<ReadingSpeed> {
  const db = openLocalDb(userId);
  const row = await db.meta.get(READING_SPEED_KEY);
  return (row?.value as ReadingSpeed | undefined) ?? UNKNOWN_READING_SPEED;
}

const IDENTITY_KEY = "navIdentity";

/**
 * The account's own name and email, as the header shows them.
 *
 * Kept locally for the same reason the reading speed is: the header has to
 * render before — and eventually without — a round trip. It is the reader's
 * own identity rather than anything private to the app, and it lives in the
 * store that sign-out deletes.
 */
export async function saveIdentity(
  userId: string,
  identity: NavIdentity,
): Promise<void> {
  const db = openLocalDb(userId);
  await db.meta.put({ key: IDENTITY_KEY, value: identity });
}

export async function readIdentity(userId: string): Promise<NavIdentity | null> {
  const db = openLocalDb(userId);
  const row = await db.meta.get(IDENTITY_KEY);
  return (row?.value as NavIdentity | undefined) ?? null;
}
