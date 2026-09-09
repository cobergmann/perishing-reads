"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { currentAccountId } from "@/lib/supabase/client";
import { formatBytes, storageReport, type StorageReport } from "@/lib/local/device";
import { listDownloads, removeDownload } from "@/lib/local/store";
import { evictReaderShell } from "@/lib/offline-cache";
import { announceDownloadsChanged } from "@/app/components/downloaded-badge";
import type { LocalItem } from "@/lib/local/db";
import { BUTTON_SECONDARY } from "@/app/components/ui";
import { SkeletonBlock } from "@/app/components/skeleton";

// What this device is holding, and how much room it is taking.
//
// Downloads are the one thing the app puts on someone's device and leaves
// there, so there has to be somewhere that says what they are and offers to
// stop. Without it "download" is a one-way door with no handle on the far
// side.

export function DownloadsSection() {
  const [userId, setUserId] = useState<string | null>(null);
  const [items, setItems] = useState<LocalItem[] | null>(null);
  const [space, setSpace] = useState<StorageReport | null>(null);

  const refresh = useCallback(async (id: string) => {
    const [kept, report] = await Promise.all([listDownloads(id), storageReport()]);
    setItems(kept);
    setSpace(report);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = await currentAccountId();
      if (cancelled || !id) return;
      setUserId(id);
      await refresh(id);
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  async function remove(itemId: string) {
    if (!userId) return;
    await removeDownload(userId, itemId);
    await evictReaderShell(itemId);
    announceDownloadsChanged();
    await refresh(userId);
  }

  return (
    <section className="space-y-3 border-t border-border pt-6">
      <h2 className="text-sm font-medium">Downloads on this device</h2>

      {items === null ? (
        <SkeletonBlock className="h-16 w-full" />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">
          Nothing kept on this device yet. Download an article from its menu
          in the library and it will be readable here with no connection.
          Downloads belong to the device you make them on — an article kept on
          a laptop is not kept on a phone.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-4">
              <Link
                href={`/items/${item.id}`}
                className="min-h-11 flex-1 py-2 text-sm hover:underline"
              >
                {item.title}
              </Link>
              {/* A full touch target, and its own gap: this sits beside a
                  link, and the two being a thumb's width apart is the
                  difference between removing a download and opening it. */}
              <button
                type="button"
                onClick={() => remove(item.id)}
                className={`${BUTTON_SECONDARY} flex min-h-11 shrink-0 items-center px-3 text-xs`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {space?.usage !== null && space !== null && (
        <p className="text-xs text-muted">
          Using {formatBytes(space.usage!)}
          {space.quota !== null && ` of about ${formatBytes(space.quota)}`}
          {". "}
          {space.persisted
            ? "This browser has agreed to keep it."
            : "This browser may clear it if the device runs short of space."}
        </p>
      )}
    </section>
  );
}
