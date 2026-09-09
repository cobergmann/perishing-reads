"use client";

import { useEffect, useState } from "react";
import { getReaderPayload } from "@/app/items/[id]/reader-payload";
import { currentAccountId } from "@/lib/supabase/client";
import { requestPersistentStorage } from "@/lib/local/device";
import { cacheReaderShell, evictReaderShell } from "@/lib/offline-cache";
import { announceDownloadsChanged } from "./downloaded-badge";
import {
  isDownloaded,
  markDownloaded,
  removeDownload,
  saveItem,
} from "@/lib/local/store";

// Keeping an article on this device, on purpose.
//
// The reader already stores what it opens, so this is not what puts the text
// on the device — it is the reader saying the copy should survive not having
// a network, which is a claim on storage the app is not entitled to make on
// its own. That is why it is a deliberate action rather than something that
// happens by reading.

type State =
  | { status: "loading" }
  | { status: "off" }
  | { status: "working" }
  | { status: "on" }
  | { status: "failed"; reason: string };

// A browser out of room throws this, by name, from the IndexedDB write. It is
// the one failure worth its own sentence: nothing the reader does differently
// will help except making space.
function isOutOfSpace(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")
  );
}

export function DownloadControl({
  itemId,
  onDone,
}: {
  itemId: string;
  onDone?: () => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = await currentAccountId();
      if (cancelled) return;
      setUserId(id);
      if (!id) return setState({ status: "off" });
      const kept = await isDownloaded(id, itemId);
      if (!cancelled) setState({ status: kept ? "on" : "off" });
    })();
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  async function download() {
    if (!userId) return;
    setState({ status: "working" });
    try {
      const payload = await getReaderPayload(itemId);
      if (!payload) {
        setState({ status: "failed", reason: "This article is no longer here." });
        return;
      }
      await saveItem(userId, payload.item, payload.highlights);
      await markDownloaded(userId, itemId);
      // The text alone is not enough. Downloading from the library means the
      // reader has not opened the article, so the service worker has never
      // seen its page — without this the words are on the device and the
      // page that renders them is not, and it opens offline as the "you're
      // offline" screen with its own content sitting in storage.
      await cacheReaderShell(itemId);
      // Asked now rather than at startup: this is the first moment there is
      // anything worth keeping, so it is the first moment the question means
      // something to whoever is being asked.
      await requestPersistentStorage();
      setState({ status: "on" });
      announceDownloadsChanged();
      onDone?.();
    } catch (error) {
      setState({
        status: "failed",
        reason: isOutOfSpace(error)
          ? "No room left on this device."
          : "Couldn't download — check your connection.",
      });
    }
  }

  async function remove() {
    if (!userId) return;
    setState({ status: "working" });
    try {
      await removeDownload(userId, itemId);
      await evictReaderShell(itemId);
      setState({ status: "off" });
      announceDownloadsChanged();
      onDone?.();
    } catch {
      setState({ status: "failed", reason: "Couldn't remove it. Try again." });
    }
  }

  const ITEM =
    "block w-full px-3 py-2 text-left text-sm hover:underline disabled:opacity-50";

  if (state.status === "loading") {
    return <span className={`${ITEM} text-muted`}>Checking…</span>;
  }

  if (state.status === "failed") {
    return (
      <div className="px-3 py-2 text-sm">
        <p className="text-danger">{state.reason}</p>
        <button
          type="button"
          onClick={() => setState({ status: "off" })}
          className="mt-1 text-xs text-muted hover:underline"
        >
          Back
        </button>
      </div>
    );
  }

  const on = state.status === "on";
  const working = state.status === "working";

  return (
    <button
      type="button"
      role="menuitem"
      onClick={on ? remove : download}
      disabled={working}
      className={ITEM}
    >
      {working
        ? "Working…"
        : on
          ? "Remove from this device"
          : "Download to this device"}
    </button>
  );
}
