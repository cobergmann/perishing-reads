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
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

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

    // Everything else — navigations, RSC payloads, Server Actions, Supabase —
    // is fetched and never stored. Offline, a document request fails here and
    // falls through to the /offline entry below.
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
