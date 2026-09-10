"use client";

import { useEffect, useState } from "react";
import { currentAccountId } from "@/lib/supabase/client";
import { isDownloaded } from "@/lib/local/store";

/**
 * Fired whenever a download is added or removed, so every badge on the page
 * re-checks itself.
 *
 * The library shows a row per article and each row asks about its own item,
 * so without this a download made from one row's menu would leave the badge
 * on that row — and any other view of the same article — showing yesterday's
 * answer until the page was reloaded.
 */
export const DOWNLOADS_CHANGED = "perishing-reads:downloads-changed";

export function announceDownloadsChanged(): void {
  window.dispatchEvent(new Event(DOWNLOADS_CHANGED));
}

// Whether this article is on this device, said plainly and while online too.
//
// A reader deciding what to keep before a flight cannot do it from a menu
// that only reveals the answer once opened — the question "what have I
// already got?" is asked of the whole list at once, which means the answer
// belongs on the list.
export function DownloadedBadge({ itemId }: { itemId: string }) {
  const [kept, setKept] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const userId = await currentAccountId();
      if (cancelled || !userId) return;
      try {
        const answer = await isDownloaded(userId, itemId);
        if (!cancelled) setKept(answer);
      } catch {
        // No local storage here, so nothing is kept on this device.
      }
    }

    check();
    window.addEventListener(DOWNLOADS_CHANGED, check);
    return () => {
      cancelled = true;
      window.removeEventListener(DOWNLOADS_CHANGED, check);
    };
  }, [itemId]);

  if (!kept) return null;

  // The word costs about a third of a phone-width row, next to a progress
  // badge and a menu button that are already there — enough to push a title
  // into four wrapped lines. The arrow carries the meaning on its own once
  // it has been seen beside the word on a wider screen, and the label stays
  // available to a screen reader and to a long press either way.
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 border border-border-strong px-1.5 py-0.5 text-xs whitespace-nowrap text-muted"
      title="Kept on this device — readable with no connection"
    >
      <span aria-hidden>↓</span>
      <span className="sr-only">Kept on this device</span>
      <span aria-hidden className="hidden sm:inline">
        Offline
      </span>
    </span>
  );
}
