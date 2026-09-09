"use client";

import { useEffect, useState } from "react";
import { currentAccountId } from "@/lib/supabase/client";
import { listDownloads } from "@/lib/local/store";
import type { LocalItem } from "@/lib/local/db";

// The way back to what you kept.
//
// This page is where every offline tap lands — the app icon opens the
// library, the library needs a network, and so the reader arrives here. If it
// only apologised, downloads would be unreachable at precisely the moment
// they exist for: on the device, readable, and with nothing on screen willing
// to open them. That is not a limitation to write down, it is the feature
// not working.
//
// Plain anchors rather than next/link on purpose. A client navigation fetches
// route data, which offline is held pending and never resolves; a document
// request is the thing the service worker can answer out of its cache.

export function AvailableOffline() {
  const [items, setItems] = useState<LocalItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const userId = await currentAccountId();
      if (cancelled) return;
      if (!userId) return setItems([]);
      try {
        const kept = await listDownloads(userId);
        if (!cancelled) setItems(kept);
      } catch {
        if (!cancelled) setItems([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Nothing is claimed until it is known. Saying "you have no downloads"
  // before the store has answered would be wrong exactly as often as it was
  // slow.
  if (items === null || items.length === 0) return null;

  return (
    <section className="space-y-3 border-t border-border pt-6">
      <h2 className="text-sm font-medium">Available offline</h2>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`/items/${item.id}`}
              className="flex min-h-11 items-center font-reading text-lg hover:underline"
            >
              {item.title}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
