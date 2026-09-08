// The service worker source. Bundled by @serwist/turbopack (see
// app/[path]/route.ts) and served from /sw.js.
//
// The one rule this file exists to enforce: NOTHING BELONGING TO A USER GOES
// IN A SERVICE-WORKER CACHE. A Cache Storage entry is keyed by URL and nothing
// else — not by account, not by session. Serwist's own `defaultCache` ends in
// a catch-all that stores every same-origin GET, which on this app would mean
// one reader's library HTML being served to whoever opens the browser next.
// So the runtime strategies below cache the build's own immutable assets and
// refuse everything else.
//
// That leaves user data to be held where it can be scoped and purged: the
// per-account IndexedDB store the reader reads from. The worker's job is only
// to make the app itself start without a network.
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
  type SerwistPlugin,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/**
 * Stores a reader page only when it is actually a reader page.
 *
 * A request for /items/<id> without a session is answered by the proxy with
 * a redirect to /login, and a navigation's fetch turns that into an
 * `opaqueredirect` — status 0, no body, nothing readable. Left to itself
 * NetworkFirst stored that under the reader's own URL, so the item a reader
 * had downloaded would open offline as a blank page: not the article, not the
 * offline fallback, nothing. Caching the login page itself would be no
 * better.
 *
 * Anything that is not a plain 200 is therefore refused, and the cache keeps
 * whatever real shell it already had.
 */
const onlyRealShells: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) =>
    response.status === 200 && !response.redirected ? response : null,
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Build output is content-hashed, so a URL here always means the same
    // bytes. This is a safety net rather than the main path — everything under
    // /_next/static is already in the precache manifest — but it covers a
    // chunk requested across a deploy boundary, when the running page is older
    // than the worker that just took over.
    {
      matcher: ({ url, sameOrigin }) =>
        sameOrigin && url.pathname.startsWith("/_next/static/"),
      handler: new CacheFirst({
        cacheName: "next-static",
        plugins: [
          new ExpirationPlugin({
            maxEntries: 128,
            maxAgeSeconds: 30 * 24 * 60 * 60,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // The reader page, and only the reader page.
    //
    // This is the one document allowed into a cache, and it took until the
    // header stopped naming the signed-in reader for it to be allowed at all.
    // What is stored is a shell: an item id and the code to render one. The
    // article, the highlights, the progress and the reader's own name all
    // arrive afterwards, out of a store that belongs to one account — none of
    // it is in here, which is what makes a cache keyed by URL alone safe.
    //
    // A navigation only. A Server Action posts to this same path, and a POST
    // carrying a highlight must never be answered from a cache.
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        request.mode === "navigate" &&
        url.pathname.startsWith("/items/"),
      handler: new NetworkFirst({
        cacheName: "reader-shell",
        plugins: [
          onlyRealShells,
          new ExpirationPlugin({
            maxEntries: 64,
            maxAgeSeconds: 30 * 24 * 60 * 60,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },

    // Everything else — other navigations, RSC payloads, Server Actions,
    // Supabase — is fetched and never stored. Offline, a document request
    // fails here and falls through to the /offline entry below.
    {
      matcher: () => true,
      handler: new NetworkOnly(),
    },
  ],

  // Precached separately (see additionalPrecacheEntries in the route config)
  // because it is a rendered route, not a file on disk.
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();
