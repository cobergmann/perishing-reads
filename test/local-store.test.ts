// A browser database, exercised in Node. fake-indexeddb installs a real
// IndexedDB implementation onto the globals Dexie reaches for, so these run
// the actual storage engine rather than a stand-in for it — the transaction
// and deleteDatabase behaviour the store depends on is the point, and a mock
// would be asserting against my own assumptions instead of the API's.
import "fake-indexeddb/auto";

import { test } from "node:test";
import assert from "node:assert/strict";
import { localDbName } from "@/lib/local/db";
import {
  isDownloaded,
  listDownloads,
  listItems,
  markDownloaded,
  purgeAccount,
  readIdentity,
  readItem,
  removeDownload,
  removeItem,
  saveIdentity,
  saveItem,
  type StoredItem,
} from "@/lib/local/store";
import { formatBytes } from "@/lib/local/device";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

function item(id: string, overrides: Partial<StoredItem["item"]> = {}) {
  return {
    id,
    title: `Item ${id}`,
    authors: ["A Writer"],
    source: "ARTICLE",
    sourceUrl: null,
    content: "the quick brown fox jumps over the lazy dog",
    formatting: null,
    progress: 0,
    wordCount: 9,
    pageCount: null,
    storagePath: null,
    syncedAt: 1,
    downloadedAt: null,
    ...overrides,
  };
}

function highlight(id: string, itemId: string, start: number, end: number) {
  return {
    id,
    itemId,
    text: "brown",
    startOffset: start,
    endOffset: end,
    note: null,
    createdAt: 1,
  };
}

test("a database is named after the account it belongs to", () => {
  assert.equal(localDbName(ALICE), `perishing-reads:${ALICE}`);
  assert.notEqual(localDbName(ALICE), localDbName(BOB));
});

test("an id that could collide with another account is refused", () => {
  // The name is the only thing separating one account's store from another's.
  // An id carrying the separator could name a database that is already
  // someone else's.
  assert.throws(() => localDbName("abc:def"));
  assert.throws(() => localDbName("../elsewhere"));
  assert.throws(() => localDbName(""));
});

test("an item comes back with its highlights, in reading order", async () => {
  await saveItem(ALICE, item("i1"), [
    highlight("h2", "i1", 20, 25),
    highlight("h1", "i1", 4, 9),
  ]);

  const got = await readItem(ALICE, "i1");
  assert.equal(got?.item.title, "Item i1");
  assert.deepEqual(
    got?.highlights.map((h) => h.id),
    ["h1", "h2"],
    "highlights render in offset order, not insertion order",
  );

  await purgeAccount(ALICE);
});

test("saving an item again replaces its highlights rather than adding to them", async () => {
  // A highlight deleted on another device has to stop existing here too, and
  // it can only do that by the local set being replaced wholesale.
  await saveItem(ALICE, item("i1"), [
    highlight("h1", "i1", 4, 9),
    highlight("h2", "i1", 20, 25),
  ]);
  await saveItem(ALICE, item("i1"), [highlight("h1", "i1", 4, 9)]);

  const got = await readItem(ALICE, "i1");
  assert.deepEqual(got?.highlights.map((h) => h.id), ["h1"]);

  await purgeAccount(ALICE);
});

test("an item nobody stored reads back as nothing, not as an empty item", async () => {
  assert.equal(await readItem(ALICE, "never-saved"), null);
  await purgeAccount(ALICE);
});

test("one account cannot read another's items", async () => {
  // The separation this whole design exists for. Alice's item is not merely
  // filtered out of Bob's results — it is not in the database Bob opens.
  await saveItem(ALICE, item("shared-id"), [highlight("h1", "shared-id", 4, 9)]);

  assert.equal(await readItem(BOB, "shared-id"), null);
  assert.deepEqual(await listItems(BOB), []);
  assert.equal((await readItem(ALICE, "shared-id"))?.item.title, "Item shared-id");

  await purgeAccount(ALICE);
  await purgeAccount(BOB);
});

test("signing out takes the account's data with it", async () => {
  await saveItem(ALICE, item("i1"), [highlight("h1", "i1", 4, 9)]);
  await saveItem(ALICE, item("i2"), []);
  assert.equal((await listItems(ALICE)).length, 2);

  await purgeAccount(ALICE);

  assert.deepEqual(await listItems(ALICE), []);
  assert.equal(await readItem(ALICE, "i1"), null);
});

test("purging one account leaves the other alone", async () => {
  // A shared browser with two accounts on it: signing out of one is not a
  // reason to lose the other's copy.
  await saveItem(ALICE, item("a1"), []);
  await saveItem(BOB, item("b1"), []);

  await purgeAccount(ALICE);

  assert.deepEqual(await listItems(ALICE), []);
  assert.deepEqual((await listItems(BOB)).map((i) => i.id), ["b1"]);

  await purgeAccount(BOB);
});

test("purging an account that stored nothing is not an error", async () => {
  // Sign-out runs this whether or not anything was ever downloaded, so it has
  // to be safe on a device that has only ever been read online.
  await purgeAccount(BOB);
  await purgeAccount(BOB);
});

test("the store is usable again after a purge", async () => {
  // Signing back in on the same device must not need the tab reloaded: the
  // purge closes the handle, so the next call has to open a fresh one.
  await saveItem(ALICE, item("i1"), []);
  await purgeAccount(ALICE);

  await saveItem(ALICE, item("i2"), [highlight("h1", "i2", 4, 9)]);
  assert.deepEqual((await listItems(ALICE)).map((i) => i.id), ["i2"]);
  assert.equal((await readItem(ALICE, "i2"))?.highlights.length, 1);

  await purgeAccount(ALICE);
});

test("removing one item leaves the rest of the library", async () => {
  await saveItem(ALICE, item("keep"), [highlight("h1", "keep", 4, 9)]);
  await saveItem(ALICE, item("drop"), [highlight("h2", "drop", 4, 9)]);

  await removeItem(ALICE, "drop");

  assert.deepEqual((await listItems(ALICE)).map((i) => i.id), ["keep"]);
  assert.equal(await readItem(ALICE, "drop"), null);
  assert.equal((await readItem(ALICE, "keep"))?.highlights.length, 1);

  await purgeAccount(ALICE);
});

test("a removed item takes its highlights with it", async () => {
  // Orphaned highlights would be invisible but would come back attached to
  // the next item that happened to reuse the id.
  await saveItem(ALICE, item("i1"), [highlight("h1", "i1", 4, 9)]);
  await removeItem(ALICE, "i1");
  await saveItem(ALICE, item("i1"), []);

  assert.deepEqual((await readItem(ALICE, "i1"))?.highlights, []);

  await purgeAccount(ALICE);
});

test("the library lists most recently synced first", async () => {
  await saveItem(ALICE, item("old", { syncedAt: 100 }), []);
  await saveItem(ALICE, item("new", { syncedAt: 300 }), []);
  await saveItem(ALICE, item("mid", { syncedAt: 200 }), []);

  assert.deepEqual((await listItems(ALICE)).map((i) => i.id), ["new", "mid", "old"]);

  await purgeAccount(ALICE);
});

// --- the header's own copy of who you are ------------------------------

const JANE = {
  email: "jane@example.com",
  username: "janedoe",
  firstName: "Jane",
  lastName: "Doe",
};

test("the header's identity survives so it can render with no network", async () => {
  assert.equal(await readIdentity(ALICE), null);
  await saveIdentity(ALICE, JANE);
  assert.deepEqual(await readIdentity(ALICE), JANE);
  await purgeAccount(ALICE);
});

test("one account's identity is not readable as another's", async () => {
  // The header would otherwise greet whoever is signed in by the name of
  // whoever was signed in last, which is the whole failure this store's
  // separation exists to prevent.
  await saveIdentity(ALICE, JANE);
  assert.equal(await readIdentity(BOB), null);
  await purgeAccount(ALICE);
  await purgeAccount(BOB);
});

test("signing out takes the stored identity with it", async () => {
  await saveIdentity(ALICE, JANE);
  await purgeAccount(ALICE);
  assert.equal(await readIdentity(ALICE), null);
});

// --- downloads --------------------------------------------------------

test("opening an article is not the same as keeping it", async () => {
  // The reader stores everything it opens. If that counted as downloaded,
  // the word would mean nothing and nothing could be deliberately let go.
  await saveItem(ALICE, item("read-once"), []);

  assert.equal(await isDownloaded(ALICE, "read-once"), false);
  assert.deepEqual(await listDownloads(ALICE), []);
  assert.equal((await listItems(ALICE)).length, 1, "but the copy is still there");

  await purgeAccount(ALICE);
});

test("keeping an article marks the copy already stored", async () => {
  await saveItem(ALICE, item("keep-me"), []);
  await markDownloaded(ALICE, "keep-me", 5_000);

  assert.equal(await isDownloaded(ALICE, "keep-me"), true);
  assert.deepEqual((await listDownloads(ALICE)).map((i) => i.id), ["keep-me"]);

  await purgeAccount(ALICE);
});

test("refreshing a kept article does not quietly unpin it", async () => {
  // The payload comes from the server, which knows nothing about what this
  // device chose to keep — so it says null, every time the reader opens the
  // article. If that won, a download would evaporate on being read.
  await saveItem(ALICE, item("keep-me"), []);
  await markDownloaded(ALICE, "keep-me", 5_000);

  await saveItem(ALICE, item("keep-me", { syncedAt: 999 }), []);

  assert.equal(await isDownloaded(ALICE, "keep-me"), true);
  assert.equal((await readItem(ALICE, "keep-me"))?.item.syncedAt, 999);

  await purgeAccount(ALICE);
});

test("removing a download gives the space back, not just the pin", async () => {
  // "Remove download" that left the bytes behind would be a lie about what
  // it did.
  await saveItem(ALICE, item("drop-me"), [highlight("h1", "drop-me", 4, 9)]);
  await markDownloaded(ALICE, "drop-me");

  await removeDownload(ALICE, "drop-me");

  assert.deepEqual(await listDownloads(ALICE), []);
  assert.equal(await readItem(ALICE, "drop-me"), null);
  assert.deepEqual(await listItems(ALICE), []);

  await purgeAccount(ALICE);
});

test("downloads list most recently kept first", async () => {
  await saveItem(ALICE, item("old"), []);
  await saveItem(ALICE, item("new"), []);
  await saveItem(ALICE, item("never"), []);
  await markDownloaded(ALICE, "old", 100);
  await markDownloaded(ALICE, "new", 300);

  assert.deepEqual((await listDownloads(ALICE)).map((i) => i.id), ["new", "old"]);

  await purgeAccount(ALICE);
});

test("one account's downloads are not another's", async () => {
  await saveItem(ALICE, item("shared-id"), []);
  await markDownloaded(ALICE, "shared-id");
  await saveItem(BOB, item("shared-id"), []);

  assert.equal(await isDownloaded(BOB, "shared-id"), false);
  assert.deepEqual(await listDownloads(BOB), []);

  await purgeAccount(ALICE);
  await purgeAccount(BOB);
});

test("storage sizes read as sizes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1024 * 1024 * 3.5), "3.5 MB");
  assert.equal(formatBytes(1024 * 1024 * 40), "40 MB");
  assert.equal(formatBytes(1024 ** 3 * 2), "2.0 GB");
});
