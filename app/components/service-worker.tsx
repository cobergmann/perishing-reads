"use client";

import { useEffect } from "react";

// Registers /sw.js. Rendered once from the root layout, and deliberately not
// a provider wrapping the tree: nothing in the app reads worker state, so a
// context here would only add a client boundary at the root for no one.
//
// Registration is skipped in development. Serwist builds a worker there too,
// but a worker that outlives a dev-server restart serves the previous build's
// hashed chunks against a new build that no longer has them — which looks
// like the app randomly failing to load rather than like a stale cache.
// See the README on how to exercise the offline path locally.
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "development") return;
    if (!("serviceWorker" in navigator)) return;

    // Registering after load keeps the worker's own install (and its precache
    // fetches) from competing for bandwidth with the page the reader is
    // actually waiting for.
    const register = () => {
      // updateViaCache: "none" stops the browser's HTTP cache from answering
      // the update check with the copy it already has, which would strand a
      // client on an old worker for as long as the cached response is fresh.
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // An unregistrable worker means no offline support, not a broken
          // app — everything still works online, so this stays quiet.
        });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register);
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
