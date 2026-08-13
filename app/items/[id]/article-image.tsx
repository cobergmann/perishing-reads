"use client";

import { useEffect, useState } from "react";

// Article images render as a small fixed-size thumbnail rather than at
// natural size — deliberately too small to read details off, so expanding is
// the expected next step rather than an edge case. Because the box size
// never depends on the image's own dimensions, it doesn't change when the
// image loads (or fails to), so scrollHeight is stable from first paint —
// this is what keeps the reading-progress calculation in ProgressTracker
// simple. The expanded view opens in a fixed-position overlay outside
// document flow, so it never affects scrollHeight either.
export function ArticleImage({ src, alt }: { src: string; alt: string }) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setExpanded(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [expanded]);

  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label={alt ? `Expand image: ${alt}` : "Expand image"}
        className="group relative mb-5 block h-32 w-32 shrink-0 cursor-zoom-in overflow-hidden border border-border-strong bg-border/40"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover" />
        <span className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-background/80 text-foreground opacity-80 group-hover:opacity-100">
          <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/85 p-6"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </>
  );
}
