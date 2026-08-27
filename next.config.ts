import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Pasted HTML can be large. PDFs no longer come through here at all —
      // they go straight to Supabase Storage from the browser.
      bodySizeLimit: "4mb",
    },

    // Holds a failed navigation or Server Action pending and retries it when
    // the connection returns, instead of rejecting. This covers a drop while
    // the app is open; it does not survive a reload, which is what the
    // service worker and the local store are for.
    useOffline: true,
  },

  async headers() {
    return [
      {
        // Serving the worker from a Route Handler means it inherits the
        // route's own caching, which is s-maxage=31536000 — a year of CDN
        // cache on the one file that decides which version of the app every
        // installed client runs. A stale worker there is not recoverable from
        // the client side, so it is pinned to always revalidate.
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
