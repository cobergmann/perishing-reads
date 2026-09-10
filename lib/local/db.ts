import Dexie, { type EntityTable } from "dexie";

// The reader's own copy of what it has open, held in the browser.
//
// ONE DATABASE PER ACCOUNT. This is the decision the rest of the file hangs
// off, so it is worth saying why it is not a `userId` column with a `where`
// clause on every read.
//
// The server has row-level security behind it and a session on every request.
// The browser has neither: whatever is in IndexedDB is readable by whatever
// runs on this origin, for whoever is sitting there. The protection that is
// actually available is not filtering, it is separation — and separation is
// only worth anything if forgetting it is impossible rather than merely
// discouraged. With a column, one query written without its `where` leaks one
// reader's library to the next person to use the browser, and nothing fails
// visibly when it happens. With a database per account there is no query to
// forget: the wrong account's data is not in the handle you are holding.
//
// It also makes signing out exact. Purging is deleteDatabase() — one call,
// all of it, nothing left behind to sweep up and no chance of a stray row
// surviving a filter that did not quite match.

/** An item, as much of it as the reader needs to render without a network. */
export type LocalItem = {
  id: string;
  title: string;
  authors: string[];
  source: string;
  sourceUrl: string | null;
  content: string;
  formatting: unknown | null;
  progress: number;
  wordCount: number;
  pageCount: number | null;
  /**
   * Present on PDF items. Kept so the reader can tell a PDF from an article
   * exactly as the server does — by the presence of a stored file, not by
   * `source`, which the reader can set to PDF on anything.
   *
   * A PDF's bytes are deliberately not stored: PDFs are out of scope for
   * offline reading, so this is here to be recognised, not to be read.
   */
  storagePath: string | null;
  /** When the server last confirmed this copy. */
  syncedAt: number;
  /**
   * When the reader asked to keep this one, or null if they never did.
   *
   * The reader already stores every article it opens, so without this
   * "downloaded" would mean nothing — everything read once would qualify, and
   * nothing could be deliberately kept or deliberately let go. A copy with no
   * downloadedAt is a cache: useful while it lasts, and free to discard.
   *
   * Null rather than absent, and indexed: IndexedDB indexes skip null keys,
   * so a query over this returns exactly the kept ones without a filter.
   */
  downloadedAt: number | null;
};

export type LocalHighlight = {
  id: string;
  itemId: string;
  text: string;
  startOffset: number;
  endOffset: number;
  note: string | null;
  createdAt: number;
};

/**
 * Account-level state that is not about any one item, keyed by name.
 *
 * Today that is the reading speed, which the header needs to say how long is
 * left of an article. It is a property of the reader rather than of the
 * item, so it cannot ride along on one — and it has to be here rather than
 * recomputed, because the sessions it is derived from live on the server.
 */
export type LocalMeta = {
  key: string;
  value: unknown;
};

/**
 * One write the reader made that the server has not accepted yet.
 *
 * Queued whether or not there is a connection. A single path is easier to be
 * right about than two, and replaying a write that already landed is safe —
 * every one of them carries a client-minted id, which is what the upserts
 * behind them were built for.
 */
export type OutboxEntry = {
  id: string;
  /**
   * Position in the queue, and the order it drains in.
   *
   * Not a timestamp. Two writes made in the same millisecond — a highlight
   * and the undo that removes it — compare equal on a clock, and a tiebreak
   * on a random id then decides their order at random. Getting that pair
   * backwards sends the delete before the create, and the highlight the
   * reader removed is the one left behind on the server.
   */
  seq: number;
  /** What to do, and to what. See lib/local/outbox.ts. */
  kind: OutboxKind;
  payload: unknown;
  createdAt: number;
  attempts: number;
  /**
   * Set on writes where only the newest matters — a progress percentage, a
   * note's text. A new entry with the same key replaces the one waiting
   * rather than queueing behind it, so a reader who scrolls an article for
   * twenty minutes offline arrives with one progress write, not four hundred.
   *
   * Absent on writes that accumulate: a highlight made is not a correction to
   * the highlight before it.
   */
  dedupeKey?: string;
};

export type OutboxKind =
  | "highlight.create"
  | "highlight.note"
  | "highlight.delete"
  | "item.progress"
  | "reading.session";

export type LocalDb = Dexie & {
  items: EntityTable<LocalItem, "id">;
  highlights: EntityTable<LocalHighlight, "id">;
  meta: EntityTable<LocalMeta, "key">;
  outbox: EntityTable<OutboxEntry, "id">;
};

const NAME_PREFIX = "perishing-reads";

/**
 * The database name for one account.
 *
 * Names are the only thing distinguishing one account's store from another's,
 * so an id that could contain the separator would let two accounts collide.
 * Supabase ids are UUIDs and cannot, but this refuses anything else rather
 * than trusting that to stay true.
 */
export function localDbName(userId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) {
    throw new Error("Refusing to name a local database after an unexpected id.");
  }
  return `${NAME_PREFIX}:${userId}`;
}

// Opening the same database twice gives two connections, and a version
// upgrade blocks while any of them is still open. Handles are kept so a
// second caller gets the first one back.
const open = new Map<string, LocalDb>();

export function openLocalDb(userId: string): LocalDb {
  const name = localDbName(userId);
  const existing = open.get(name);
  // A handle can be closed without this map being told: deleting a database
  // closes every connection to it, and the sweep on load deletes the
  // databases of accounts that are not signed in — which, in a second tab
  // signed in as one of them, is this handle. Holding on to a closed one
  // leaves that tab quietly unable to read its own store until it is
  // reloaded, so a closed handle is dropped and reopened instead.
  if (existing?.isOpen()) return existing;
  if (existing) open.delete(name);

  const db = new Dexie(name) as LocalDb;
  // Only the fields queried by something need to be indexed. `itemId` is how
  // the reader collects an item's highlights; everything else is reached by
  // primary key.
  db.version(1).stores({
    items: "id",
    highlights: "id, itemId",
  });
  // Declared as an upgrade rather than folded into version 1 so a store
  // written by the previous version opens rather than being thrown away.
  // Adding a table needs no data migration — Dexie creates it empty.
  db.version(2).stores({
    items: "id",
    highlights: "id, itemId",
    meta: "key",
  });
  // Adding an index needs the rows to have the field, so copies stored by an
  // earlier version are stamped as not-downloaded on the way through. They
  // were caches, and that is what they stay.
  db.version(3)
    .stores({
      items: "id, downloadedAt",
      highlights: "id, itemId",
      meta: "key",
    })
    .upgrade((tx) =>
      tx
        .table<LocalItem>("items")
        .toCollection()
        .modify((item) => {
          item.downloadedAt ??= null;
        }),
    );
  db.version(4).stores({
    items: "id, downloadedAt",
    highlights: "id, itemId",
    meta: "key",
    outbox: "id, createdAt, dedupeKey",
  });
  // seq replaces createdAt as the drain order — see OutboxEntry.seq for why a
  // clock was not good enough. Entries queued under v4 are given a seq from
  // their timestamps, which is the best order available for them and no worse
  // than the one they already had.
  db.version(5)
    .stores({
      items: "id, downloadedAt",
      highlights: "id, itemId",
      meta: "key",
      outbox: "id, seq, dedupeKey",
    })
    .upgrade(async (tx) => {
      const table = tx.table<OutboxEntry>("outbox");
      const entries = await table.toArray();
      entries.sort((a, b) => a.createdAt - b.createdAt);
      await Promise.all(
        entries.map((entry, index) => table.update(entry.id, { seq: index + 1 })),
      );
    });

  open.set(name, db);
  return db;
}

/** Drops a handle without touching the data. Used by the purge, and by tests. */
export function forgetLocalDb(userId: string): void {
  open.delete(localDbName(userId));
}
