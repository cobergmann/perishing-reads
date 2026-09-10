"use client";

import { useCallback, useEffect, useState } from "react";
import { useOffline } from "next/offline";
import { currentAccountId } from "@/lib/supabase/client";
import { pendingCount } from "@/lib/local/outbox";
import { flushOutbox } from "@/lib/sync/flush";

// Two jobs, because they are the same job: send what this device owes the
// server, and say so while it is owed.
//
// A highlight made offline is already on screen — it was written here before
// it was queued — so nothing about the reader looks like it is waiting. That
// is the right way round, and it is also why there has to be somewhere that
// admits the writing has not reached the server yet. Without it, a reader
// closing the tab on a plane has no way to know they are closing it on
// something unsent.

const IDLE_RECHECK_MS = 30_000;

export function SyncStatus() {
  const frameworkSaysOffline = useOffline();
  const [browserSaysOffline, setBrowserSaysOffline] = useState(false);
  const [owed, setOwed] = useState(0);
  const [sending, setSending] = useState(false);

  // Both, because neither answers on its own.
  //
  // useOffline starts false and only turns true once the browser fires an
  // offline event or a framework fetch fails — so an installed app launched
  // when the connection is *already* gone is told nothing: the event fired
  // before the page existed, and nothing has tried to fetch yet. navigator
  // .onLine has the opposite fault, reporting online for a device on wifi
  // with no route out, but it is right about the radio being off, which is
  // the case this banner exists for.
  const isOffline = frameworkSaysOffline || browserSaysOffline;

  const drain = useCallback(async () => {
    const userId = await currentAccountId();
    if (!userId) return;

    setOwed(await pendingCount(userId));
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    setSending(true);
    try {
      const result = await flushOutbox(userId);
      setOwed(result.remaining);
    } finally {
      setSending(false);
    }
  }, []);

  useEffect(() => {
    const readBrowser = () => setBrowserSaysOffline(!navigator.onLine);
    readBrowser();
    window.addEventListener("online", readBrowser);
    window.addEventListener("offline", readBrowser);
    return () => {
      window.removeEventListener("online", readBrowser);
      window.removeEventListener("offline", readBrowser);
    };
  }, []);

  useEffect(() => {
    const run = () => void drain();

    // The connection returning is the moment worth acting on. The interval
    // behind it is for when the browser never says so — a captive portal that
    // starts working, a radio that reconnects without firing an event.
    //
    // The first run is scheduled rather than called: reading the queue is a
    // database round trip, and doing it while React is still committing this
    // render buys a re-render nobody is waiting for.
    const first = setTimeout(run, 0);
    window.addEventListener("online", run);
    const timer = setInterval(run, IDLE_RECHECK_MS);

    return () => {
      clearTimeout(first);
      window.removeEventListener("online", run);
      clearInterval(timer);
    };
  }, [drain]);

  // Nothing owed and nothing wrong is the ordinary case, and it says nothing.
  // A banner that is always there stops being read.
  if (owed === 0 && !isOffline) return null;

  const message = isOffline
    ? owed > 0
      ? `Offline — ${owed} ${owed === 1 ? "change" : "changes"} will sync when you reconnect`
      : "Offline — anything you change is saved here first"
    : sending
      ? "Syncing…"
      : `${owed} ${owed === 1 ? "change" : "changes"} waiting to sync`;

  return (
    <output
      aria-live="polite"
      className="block border-b border-border bg-highlight/40 px-6 py-1.5 text-center text-xs text-foreground"
    >
      {message}
    </output>
  );
}
