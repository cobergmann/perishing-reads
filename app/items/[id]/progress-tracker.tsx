"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { updateProgress } from "./actions";

const HIDDEN_KEY = "reading-progress-hidden";
const SAVE_DEBOUNCE_MS = 700;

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
      const maxScroll = doc.scrollHeight - window.innerHeight;
      const value =
        maxScroll <= 0
          ? 100
          : Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100));
      percentRef.current = value;
      setPercent(value);
      maxPercentRef.current = Math.max(maxPercentRef.current, value);
      return { value, maxScroll };
    }

    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const { maxScroll } = measure();
        if (maxScroll > 0 && initialProgress > 0 && window.scrollY < 2) {
          window.scrollTo({ top: (initialProgress / 100) * maxScroll });
        }
        measure();
        scheduleSave();
      });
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
      cancelAnimationFrame(rafId);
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

  const rounded = Math.round(percent);
  const completed = rounded >= 100;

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
    </>
  );
}
