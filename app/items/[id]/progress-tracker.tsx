"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { targetHighlightId } from "@/lib/highlight-anchor";
import { resetProgress, updateProgress } from "./actions";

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
  const [, startTransition] = useTransition();
  const percentRef = useRef(initialProgress);
  const maxPercentRef = useRef(initialProgress);
  const savedRef = useRef(Math.round(initialProgress));

  useEffect(() => {
    // Read on mount only, client-side, to avoid an SSR/client markup mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(localStorage.getItem(HIDDEN_KEY) === "true");
  }, []);

  useEffect(() => {
    let saveTimeout: ReturnType<typeof setTimeout> | null = null;
    let restoreRafId: number | null = null;

    // Persists the furthest point reached, not the live scroll position — so
    // scrolling back up (e.g. to reread something, or to reach nav) never
    // regresses the saved progress, even though the on-screen indicator
    // (which reflects the live position) will dip while you do.
    function persist() {
      const rounded = Math.round(maxPercentRef.current);
      if (rounded === savedRef.current) return;
      savedRef.current = rounded;
      startTransition(() => {
        updateProgress({ itemId, progress: rounded });
      });
    }

    function scheduleSave() {
      if (saveTimeout) clearTimeout(saveTimeout);
      saveTimeout = setTimeout(persist, SAVE_DEBOUNCE_MS);
    }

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
      if (navigatingAway) {
        return { value: percentRef.current, maxScroll: 0 };
      }

      const doc = document.documentElement;
      const height = doc.scrollHeight;
      const rawScrollY = window.scrollY;
      // visualViewport.height stays stable across mobile address-bar
      // collapse/expand, unlike window.innerHeight (which changes mid-scroll
      // and would otherwise let a single address-bar event shrink maxScroll
      // and inflate progress with no corresponding reader movement).
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;

      const maxScroll = height - viewportHeight;
      const value =
        maxScroll <= 0
          ? 100
          : Math.min(100, Math.max(0, (rawScrollY / maxScroll) * 100));
      percentRef.current = value;
      setPercent(value);
      maxPercentRef.current = Math.max(maxPercentRef.current, value);
      return { value, maxScroll };
    }

    // Article images render at a fixed placeholder size (see ArticleImage),
    // so scrollHeight is normally stable from first paint — this just guards
    // against other late layout shifts (e.g. web fonts swapping in). Wait
    // for height to stop changing (or give up after RESTORE_MAX_WAIT_MS)
    // before computing the saved-position scroll target — otherwise it's
    // calculated against a too-short page and undershoots badly (can land
    // indistinguishable from 0%).
    function waitForStableHeight(onStable: () => void) {
      const start = performance.now();
      let lastHeight = -1;
      let stableFrames = 0;
      function tick() {
        const height = document.documentElement.scrollHeight;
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
    // there by now, so the `scrollY < 2` guard below would usually decline
    // anyway — but not for a highlight near the very top of the article,
    // which is exactly the case where the restore would have yanked the
    // reader away from what they clicked.
    const jumpingToHighlight = targetHighlightId() !== null;

    waitForStableHeight(() => {
      const { maxScroll } = measure();
      if (
        maxScroll > 0 &&
        initialProgress > 0 &&
        window.scrollY < 2 &&
        !jumpingToHighlight
      ) {
        window.scrollTo({ top: (initialProgress / 100) * maxScroll });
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
      if (document.visibilityState === "hidden") {
        if (saveTimeout) clearTimeout(saveTimeout);
        persist();
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("click", onLinkClick, true);
    window.addEventListener("popstate", markNavigatingAway);

    return () => {
      if (restoreRafId) cancelAnimationFrame(restoreRafId);
      window.removeEventListener("scroll", onScroll);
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
    window.scrollTo(0, 0);
    startTransition(async () => {
      await resetProgress({ itemId });
    });
  }

  const rounded = Math.round(percent);
  const completed = rounded >= 100;

  const resetButton = rounded > 0 && (
    <button
      onClick={handleReset}
      aria-label="Reset reading progress"
      title="Reset reading progress"
      className="fixed top-12 right-3 z-40 text-xs text-muted underline underline-offset-2 hover:text-foreground sm:top-[7rem]"
    >
      Reset
    </button>
  );

  if (hidden) {
    return (
      <button
        onClick={toggleHidden}
        aria-label="Show reading progress"
        title="Show reading progress"
        className="fixed top-3 right-3 z-40 h-2 w-2 rounded-full bg-border-strong opacity-50 hover:opacity-100 sm:top-[4.5rem]"
      />
    );
  }

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-40 h-[3px] bg-border">
        <div
          className={`h-full transition-[width] duration-150 ease-out ${
            completed ? "bg-success" : "bg-foreground"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <button
        onClick={toggleHidden}
        aria-label="Hide reading progress"
        title="Click to hide"
        className={`fixed top-3 right-3 z-40 border px-2 py-1 text-xs tracking-wide transition-colors sm:top-[4.5rem] ${
          completed
            ? "border-success bg-success-bg text-success"
            : "border-border-strong bg-background text-muted hover:text-foreground"
        }`}
      >
        {completed ? "✓ Completed" : `${rounded}%`}
      </button>
      {resetButton}
    </>
  );
}
