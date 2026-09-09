import Dexie from "dexie";
import { localDbName } from "./db";

// Concerns that belong to the device rather than to any one account: how much
// room there is, whether the browser will keep what it has been given, and
// what is left behind by accounts that are no longer signed in here.

/**
 * Asks the browser to stop treating this origin's storage as disposable.
 *
 * Without it, IndexedDB is "best effort": the browser may evict the whole
 * origin under storage pressure, which for a downloaded article means it
 * quietly is not there on the train. Chrome grants this silently on a site
 * the reader uses; Safari grants it to an installed app; Firefox asks. A
 * refusal is not an error — it means downloads are still kept, just not
 * guaranteed against a device running out of room.
 *
 * Called when the reader first asks to keep something, because that is the
 * first moment there is anything worth keeping and the first moment the
 * request means something to whoever is asked.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export type StorageReport = {
  /** Bytes this origin is using, or null if the browser will not say. */
  usage: number | null;
  /** Bytes it is allowed, or null if the browser will not say. */
  quota: number | null;
  persisted: boolean;
};

export async function storageReport(): Promise<StorageReport> {
  try {
    const estimate = (await navigator.storage?.estimate?.()) ?? {};
    return {
      usage: estimate.usage ?? null,
      quota: estimate.quota ?? null,
      persisted: (await navigator.storage?.persisted?.()) ?? false,
    };
  } catch {
    return { usage: null, quota: null, persisted: false };
  }
}

/** "1.2 MB", for a line of text rather than a table. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

const NAME_PREFIX = "perishing-reads:";

/**
 * Deletes the stores of accounts that are not the one signed in here.
 *
 * Sign-out already does this for the account signing out, but it can only do
 * it if sign-out happens — and it is bounded, so a second tab holding the
 * database open can outlast it. A session that simply expires, or cookies
 * cleared from the browser's own settings, never runs it at all. This is the
 * sweep that catches those, run once when the app loads and knows who it is.
 *
 * Deliberately not a purge of everything: a device where two people each sign
 * in should not lose one reader's downloads every time the other one opens
 * the app.
 */
export async function sweepOtherAccounts(currentUserId: string): Promise<string[]> {
  const keep = localDbName(currentUserId);
  let names: string[];
  try {
    names = (await indexedDB.databases?.())
      ?.map((d) => d.name)
      .filter((n): n is string => Boolean(n)) ?? [];
  } catch {
    // Not every browser will enumerate. Nothing is swept, and sign-out
    // remains the path that clears an account's copy.
    return [];
  }

  const stale = names.filter((n) => n.startsWith(NAME_PREFIX) && n !== keep);
  await Promise.all(stale.map((n) => Dexie.delete(n).catch(() => {})));
  return stale;
}
