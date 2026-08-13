"use client";

import { useEffect, useRef, useState, useTransition } from "react";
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
    // Baseline for the scroll-anchor correction below. -1 means "no sample
    // yet" so the very first measure() never treats its own initial values
    // as a delta. lastHeight/lastScrollY always hold raw (uncorrected)
    // samples so each event's delta is measured against what the browser
    // actually reported last, not against a previously-adjusted value —
    // anchorOffset is the running total that gets subtracted out instead,
    // so repeated anchor events don't lag one event behind and drift back in.
    let lastHeight = -1;
    let lastScrollY = 0;
    let anchorOffset = 0;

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

    function measure() {
      const doc = document.documentElement;
      const height = doc.scrollHeight;
      const rawScrollY = window.scrollY;
      // visualViewport.height stays stable across mobile address-bar
      // collapse/expand, unlike window.innerHeight (which changes mid-scroll
      // and would otherwise let a single address-bar event shrink maxScroll
      // and inflate progress with no corresponding reader movement).
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;

      // Lazily-loaded images with no reserved width/height grow scrollHeight
      // after mount, including ones above the current scroll position. When
      // that happens, native scroll anchoring shifts scrollY by roughly the
      // same amount to keep the visible content in place — a real scrollY
      // change, but not one the reader caused. Left uncorrected, this reads
      // as forward progress (scrollY and scrollHeight both grow by the same
      // delta, so the ratio trends upward) even with zero user input.
      // Accumulate the portion of each event's scrollY delta that matches
      // its scrollHeight delta, and subtract the running total from scrollY
      // before computing progress.
      if (lastHeight !== -1) {
        const heightDelta = height - lastHeight;
        const scrollYDelta = rawScrollY - lastScrollY;
        if (heightDelta > 0 && scrollYDelta > 0) {
          anchorOffset += Math.min(scrollYDelta, heightDelta);
        }
      }
      lastHeight = height;
      lastScrollY = rawScrollY;
      const adjustedScrollY = rawScrollY - anchorOffset;

      const maxScroll = height - viewportHeight;
      const value =
        maxScroll <= 0
          ? 100
          : Math.min(100, Math.max(0, (adjustedScrollY / maxScroll) * 100));
      percentRef.current = value;
      setPercent(value);
      maxPercentRef.current = Math.max(maxPercentRef.current, value);
      return { value, maxScroll };
    }

    // Article images load lazily with no reserved width/height, so
    // scrollHeight keeps growing for a bit after mount. Wait for it to stop
    // changing (or give up after RESTORE_MAX_WAIT_MS) before computing the
    // saved-position scroll target — otherwise it's calculated against a
    // too-short page and undershoots badly (can land indistinguishable from 0%).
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

    waitForStableHeight(() => {
      const { maxScroll } = measure();
      if (maxScroll > 0 && initialProgress > 0 && window.scrollY < 2) {
        window.scrollTo({ top: (initialProgress / 100) * maxScroll });
      }
      measure();
      scheduleSave();
    });

    function onScroll() {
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

    return () => {
      if (restoreRafId) cancelAnimationFrame(restoreRafId);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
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
      className="fixed top-[7rem] right-3 z-40 text-xs text-muted underline underline-offset-2 hover:text-foreground"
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
        className="fixed top-[4.5rem] right-3 z-40 h-2 w-2 rounded-full bg-border-strong opacity-50 hover:opacity-100"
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
        className={`fixed top-[4.5rem] right-3 z-40 border px-2 py-1 text-xs tracking-wide transition-colors ${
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
