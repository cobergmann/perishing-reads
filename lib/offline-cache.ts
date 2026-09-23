// The one cache the app writes to from both sides: the service worker fills
// it as a reader navigates, and downloading fills it deliberately.
//
// It has to be both. The worker only sees pages the reader actually visits,
// and downloading an article from the library is precisely the case where
// they have not visited it — the text would be on the device with no page to
// render it in, and the article would open offline as the "you're offline"
// page while its own words sat in storage a few hundred bytes away.

export const READER_SHELL_CACHE = "reader-shell";

export function readerShellUrl(itemId: string): string {
  return `/items/${itemId}`;
}

/**
 * Whether a response is a reader page rather than something standing in for
 * one.
 *
 * A request for a reader page without a session is answered by the proxy with
 * a redirect to /signup, which a navigation turns into an opaque response:
 * status 0, no body. Stored under the reader's own URL that becomes a blank
 * page offline — not the article, not the fallback, nothing — and it outlives
 * the visit that caused it, because the cache is keyed by URL.
 */
export function isRealShell(response: Response): boolean {
  return response.status === 200 && !response.redirected;
}

/**
 * Puts an item's reader page in the cache so it can be opened with no
 * network. Best effort: a download whose page could not be fetched is still
 * a download, and the page will be cached the first time it is opened online.
 */
export async function cacheReaderShell(itemId: string): Promise<boolean> {
  try {
    const url = readerShellUrl(itemId);
    const response = await fetch(url, { credentials: "include" });
    if (!isRealShell(response)) return false;
    const cache = await caches.open(READER_SHELL_CACHE);
    await cache.put(url, response);
    return true;
  } catch {
    return false;
  }
}

/** Drops it again, so removing a download does not leave its page behind. */
export async function evictReaderShell(itemId: string): Promise<void> {
  try {
    const cache = await caches.open(READER_SHELL_CACHE);
    await cache.delete(readerShellUrl(itemId));
  } catch {
    // No Cache Storage here, so there is nothing of it to drop.
  }
}
