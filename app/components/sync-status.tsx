"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useOffline } from "next/offline";
import { currentAccountId } from "@/lib/supabase/client";
import { pendingCount } from "@/lib/local/outbox";
import { onOutboxChange } from "@/lib/local/outbox-events";
import { flushOutbox } from "@/lib/sync/flush";

// Sends what this device owes the server, and says so only when it stays
// owed.
//
// A highlight made offline is already on screen — it was written here before
// it was queued — so nothing about the reader looks like it is waiting. That
// is the right way round, and it is also why there has to be somewhere that
// admits the writing has not reached the server yet. Without it, a reader
// closing the tab on a plane has no way to know they are closing it on
// something unsent.
//
// What there is no reason to say is that a write is in flight *now*. Every
// write is, for a moment; the reader can do nothing with the information and
// did not ask for it, and on an article being read it cost more than it was
// worth — see the note on `owed` below, and on where this renders.

const IDLE_RECHECK_MS = 30_000;

export function SyncStatus() {
  const frameworkSaysOffline = useOffline();
  const [browserSaysOffline, setBrowserSaysOffline] = useState(false);
  // What is still owed *after* an attempt to send it — never what was owed
  // before. Reporting the queue as it stands on the way in would put the
  // banner up for the length of every ordinary round trip, which is the
  // whole of what used to make it flicker: the words would change from
  // "syncing" to "waiting to sync" and the reader would be no better off.
  // A write that has not been tried yet is not news. A write that has been
  // tried and is still here is.
  const [owed, setOwed] = useState(0);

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

  // One drain at a time, and never a nudge dropped.
  //
  // The queue goes out in order and stops at the first write that does not
  // land, so two drains running at once would be two passes over the same
  // entries — harmless, since every write carries a client-minted id and the
  // server upserts, but twice the traffic for a reader who is scrolling and
  // highlighting at the same time. A nudge that arrives mid-drain is
  // remembered instead: it may be for a write queued after this pass had
  // already read the queue.
  const draining = useRef(false);
  const drainAgain = useRef(false);

  const drain = useCallback(async () => {
    if (draining.current) {
      drainAgain.current = true;
      return;
    }
    draining.current = true;
    try {
      do {
        drainAgain.current = false;
        const userId = await currentAccountId();
        if (!userId) return;

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          // Nothing will be sent with the radio off, so here the queue as it
          // stands is the honest number — it is what the reader is carrying.
          setOwed(await pendingCount(userId));
          return;
        }

        setOwed((await flushOutbox(userId)).remaining);
      } while (drainAgain.current);
    } finally {
      draining.current = false;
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

    // A write being queued is the moment to send it. Before this, the only
    // thing that noticed one was the interval below, so an ordinary write
    // made on a good connection sat here for up to thirty seconds waiting
    // for a tick — long enough that a reader scrolling an article always had
    // something owed.
    //
    // The connection returning is the other moment worth acting on. The
    // interval behind both is for when the browser never says so — a captive
    // portal that starts working, a radio that reconnects without firing an
    // event — and for a queue left over from a previous visit.
    //
    // The first run is scheduled rather than called: reading the queue is a
    // database round trip, and doing it while React is still committing this
    // render buys a re-render nobody is waiting for.
    const first = setTimeout(run, 0);
    const stopListening = onOutboxChange(run);
    window.addEventListener("online", run);
    const timer = setInterval(run, IDLE_RECHECK_MS);

    return () => {
      clearTimeout(first);
      stopListening();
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
    : `${owed} ${owed === 1 ? "change" : "changes"} waiting to sync`;

  // Hung below the header rather than stacked under it.
  //
  // As a row in the shell's column this took its height out of the scroller,
  // so the article moved down when it appeared and back up when it went —
  // and, because the scroller's own height is what reading progress is
  // measured against (see progress-tracker.tsx), the percentage twitched
  // with it. Out of flow, the text underneath does not move at all.
  //
  // Absolute within the header, which is `relative` and never scrolls,
  // rather than `fixed`: a fixed overlay is the thing iOS leaves behind
  // mid-scroll, which is why the tab bar avoids one too (see mobile-nav).
  //
  // The opaque background is the outer layer's job. The highlight tint is
  // translucent in the dark theme, so on its own it would let the article
  // show through the notice.
  return (
    <output
      aria-live="polite"
      className="absolute inset-x-0 top-full z-20 block bg-background"
    >
      <span className="block border-b border-border bg-highlight/40 px-6 py-1.5 text-center text-xs text-foreground">
        {message}
      </span>
    </output>
  );
}
