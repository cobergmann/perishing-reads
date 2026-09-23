"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { targetHighlightId } from "@/lib/highlight-anchor";
import {
  READER_STATUS_SLOT_ID,
  READING_PROGRESS_SLOT_ID,
} from "@/lib/reader-chrome";
import { scrollRoot } from "@/lib/scroll-root";
import { resetProgress } from "./actions";
import { updateProgressLocally } from "@/lib/local/mutations";
import { currentAccountId } from "@/lib/supabase/client";

const HIDDEN_KEY = "reading-progress-hidden";
const SAVE_DEBOUNCE_MS = 700;
const RESTORE_STABLE_FRAMES = 3;
const RESTORE_MAX_WAIT_MS = 1500;

export function ProgressTracker({
  itemId,
  initialProgress,
}: {
  itemId: string;
  initialProgress: number;
}) {
  const [percent, setPercent] = useState(initialProgress);
  const [hidden, setHidden] = useState(false);
  const [slots, setSlots] = useState<{
    status: HTMLElement | null;
    progress: HTMLElement | null;
  }>({ status: null, progress: null });
  const [, startTransition] = useTransition();
  const percentRef = useRef(initialProgress);
  const maxPercentRef = useRef(initialProgress);
  const savedRef = useRef(Math.round(initialProgress));

  useEffect(() => {
    // Read on mount only, client-side, to avoid an SSR/client markup mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(localStorage.getItem(HIDDEN_KEY) === "true");
  }, []);

  // The header renders the reader's top chrome and leaves these two nodes
  // empty for this component to fill (see lib/reader-chrome.ts). They exist
  // from first paint, but only the client can see them, so the portals open
  // on mount.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSlots({
      status: document.getElementById(READER_STATUS_SLOT_ID),
      progress: document.getElementById(READING_PROGRESS_SLOT_ID),
    });
  }, []);

  useEffect(() => {
    const scroller = scrollRoot();
    if (!scroller) return;

    let saveTimeout: ReturnType<typeof setTimeout> | null = null;
    let restoreRafId: number | null = null;

    // Set the instant the user does something that will navigate this tab
    // away (clicking a link, browser back/forward). Once true, measure()
    // stops reading page geometry entirely, so a scroll event that fires
    // during the DOM swap — after the article's content has already been
    // torn down but before this effect's cleanup has run to remove the
    // listener — can't read the next route's (much shorter) geometry and
    // corrupt maxPercentRef with a false 100%. This is a hard cutover on
    // user intent, not a guess based on how much the geometry changed.
    let navigatingAway = false;

    function markNavigatingAway() {
      navigatingAway = true;
    }

    // Persists the furthest point reached, not the live scroll position — so
    // scrolling back up (e.g. to reread something, or to reach nav) never
    // regresses the saved progress, even though the on-screen indicator
    // (which reflects the live position) will dip while you do.
    function persist() {
      const rounded = Math.round(maxPercentRef.current);
      if (rounded === savedRef.current) return;
      savedRef.current = rounded;
      startTransition(async () => {
        const userId = await currentAccountId();
        if (!userId) return;
        // Queued rather than sent. A reader scrolling for twenty minutes with
        // no connection makes hundreds of these, and only the last one says
        // anything the one before it did not — the queue collapses them.
        await updateProgressLocally(userId, itemId, rounded);
      });
    }

    function scheduleSave() {
      if (saveTimeout) clearTimeout(saveTimeout);
      saveTimeout = setTimeout(persist, SAVE_DEBOUNCE_MS);
    }

    // Capture phase, so this runs before Next's own handler on the <Link>
    // starts the route transition — guaranteeing navigatingAway flips
    // before any DOM mutation from the navigation can happen. Modified
    // clicks (middle-click, cmd/ctrl/shift-click) and target="_blank"
    // anchors open in a new tab rather than navigating this one away, so
    // they're excluded.
    function onLinkClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.("a[href]");
      if (anchor && anchor.getAttribute("target") !== "_blank") {
        markNavigatingAway();
      }
    }

    function measure() {
      if (navigatingAway || !scroller) {
        return { value: percentRef.current, maxScroll: 0 };
      }

      // The article scrolls inside the shell's scroller, not the document
      // (see lib/scroll-root.ts). Reading the scroller's own geometry also
      // makes the viewport height stable for free: it is a laid-out box, so
      // it no longer changes mid-scroll the way window.innerHeight did as
      // the mobile address bar collapsed — which used to shrink maxScroll
      // and inflate progress with no reader movement behind it.
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      const value =
        maxScroll <= 0
          ? 100
          : Math.min(100, Math.max(0, (scroller.scrollTop / maxScroll) * 100));
      percentRef.current = value;
      setPercent(value);
      maxPercentRef.current = Math.max(maxPercentRef.current, value);
      return { value, maxScroll };
    }

    // Article images render at a fixed placeholder size (see ArticleImage),
    // so scrollHeight is normally stable from first paint — this just guards
    // against other late layout shifts (e.g. web fonts swapping in). Wait
    // for it to stop changing (or give up after RESTORE_MAX_WAIT_MS) before
    // computing the saved-position scroll target — otherwise it's calculated
    // against a too-short page and undershoots badly (can land
    // indistinguishable from 0%).
    //
    // What is watched is maxScroll rather than scrollHeight, because that is
    // the number the restore divides by, and the two do not settle together:
    // opening an article slides the bottom tab bar away over a fifth of a
    // second (see globals.css), and every frame of that hands the scroller
    // more height without touching the article's. Watching the content alone
    // would call it stable immediately and then divide by a viewport that was
    // still a tab bar short, landing the reader a line or two past where they
    // stopped.
    function waitForStableHeight(onStable: () => void) {
      const start = performance.now();
      let lastHeight = -1;
      let stableFrames = 0;
      function tick() {
        const height = scroller
          ? scroller.scrollHeight - scroller.clientHeight
          : 0;
        if (height === lastHeight) {
          stableFrames++;
        } else {
          stableFrames = 0;
          lastHeight = height;
        }
        if (
          stableFrames >= RESTORE_STABLE_FRAMES ||
          performance.now() - start > RESTORE_MAX_WAIT_MS
        ) {
          onStable();
          return;
        }
        restoreRafId = requestAnimationFrame(tick);
      }
      restoreRafId = requestAnimationFrame(tick);
    }

    // A URL naming a highlight is a request to go to that passage, which
    // beats resuming where reading left off. The reader has already scrolled
    // there by now, so the `scrollTop < 2` guard below would usually decline
    // anyway — but not for a highlight near the very top of the article,
    // which is exactly the case where the restore would have yanked the
    // reader away from what they clicked.
    const jumpingToHighlight = targetHighlightId() !== null;

    waitForStableHeight(() => {
      const { maxScroll } = measure();
      if (
        maxScroll > 0 &&
        initialProgress > 0 &&
        scroller.scrollTop < 2 &&
        !jumpingToHighlight
      ) {
        scroller.scrollTo({ top: (initialProgress / 100) * maxScroll });
      }
      measure();
      scheduleSave();
    });

    function onScroll() {
      if (navigatingAway) return;
      measure();
      scheduleSave();
    }

    function onVisibilityChange() {
      if (document.visibilityState !== "hidden") return;
      if (saveTimeout) clearTimeout(saveTimeout);
      persist();
    }

    scroller.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("click", onLinkClick, true);
    window.addEventListener("popstate", markNavigatingAway);

    return () => {
      if (restoreRafId) cancelAnimationFrame(restoreRafId);
      scroller.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("click", onLinkClick, true);
      window.removeEventListener("popstate", markNavigatingAway);
      if (saveTimeout) clearTimeout(saveTimeout);
      persist();
    };
  }, [itemId, initialProgress, startTransition]);

  function toggleHidden() {
    setHidden((prev) => {
      const next = !prev;
      localStorage.setItem(HIDDEN_KEY, String(next));
      return next;
    });
  }

  // Resets both the persisted progress and the in-memory tracking refs —
  // resetting only the DB value would get immediately overwritten by the
  // next debounced save, since maxPercentRef would still hold the old max.
  function handleReset() {
    maxPercentRef.current = 0;
    percentRef.current = 0;
    savedRef.current = 0;
    setPercent(0);
    scrollRoot()?.scrollTo(0, 0);
    startTransition(async () => {
      await resetProgress({ itemId });
    });
  }

  const rounded = Math.round(percent);
  const completed = rounded >= 100;

  // The same two controls are laid out twice: in the header's slim reader
  // bar below sm:, and floating down the right-hand margin above it, where
  // the header row is busy with the nav. Only one of the two is ever
  // rendered at a given width — the other's container is display:none, so
  // it is out of the accessibility tree rather than a duplicate button.
  function toggleButton(className: string) {
    if (hidden) {
      return (
        <button
          onClick={toggleHidden}
          aria-label="Show reading progress"
          title="Show reading progress"
          className={`h-2 w-2 shrink-0 rounded-full bg-border-strong opacity-50 hover:opacity-100 ${className}`}
        />
      );
    }
    return (
      <button
        onClick={toggleHidden}
        aria-label="Hide reading progress"
        title="Click to hide"
        className={`border px-2 py-1 text-xs tracking-wide transition-colors ${
          completed
            ? "border-success bg-success-bg text-success"
            : "border-border-strong bg-background text-muted hover:text-foreground"
        } ${className}`}
      >
        {completed ? "✓ Completed" : `${rounded}%`}
      </button>
    );
  }

  function resetButton(className: string) {
    if (hidden || rounded === 0) return null;
    return (
      <button
        onClick={handleReset}
        aria-label="Reset reading progress"
        title="Reset reading progress"
        className={`text-xs text-muted underline underline-offset-2 hover:text-foreground ${className}`}
      >
        Reset
      </button>
    );
  }

  return (
    <>
      {slots.progress &&
        !hidden &&
        createPortal(
          <div className="h-full bg-border">
            <div
              className={`h-full transition-[width] duration-150 ease-out ${
                completed ? "bg-success" : "bg-foreground"
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>,
          slots.progress,
        )}

      {slots.status &&
        createPortal(
          <>
            {resetButton("")}
            {toggleButton("")}
          </>,
          slots.status,
        )}

      <div className="hidden sm:contents">
        {toggleButton("fixed top-[5.5rem] right-3 z-40")}
        {resetButton("fixed top-[8rem] right-3 z-40")}
      </div>
    </>
  );
}
