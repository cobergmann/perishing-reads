"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteItem } from "@/app/actions";
import { resetProgress } from "@/app/items/[id]/actions";

export function ItemActionsMenu({
  itemId,
  title,
  progress,
}: {
  itemId: string;
  title: string;
  progress: number;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setConfirming(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setConfirming(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleDelete() {
    startTransition(async () => {
      await deleteItem({ itemId });
      router.refresh();
    });
  }

  function handleResetProgress() {
    setOpen(false);
    startTransition(async () => {
      await resetProgress({ itemId });
      router.refresh();
    });
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
          setConfirming(false);
        }}
        aria-label={`Actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center border border-border-strong text-muted hover:text-foreground"
      >
        <span aria-hidden="true">⋯</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-48 border border-border-strong bg-background shadow-[0_4px_16px_rgba(0,0,0,0.12)]"
        >
          {confirming ? (
            <div className="px-3 py-2 text-sm">
              <p className="text-muted">Delete this article?</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={pending}
                  className="border border-red-700 bg-red-700 px-2 py-1 text-xs text-white disabled:opacity-50"
                >
                  {pending ? "Deleting…" : "Delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={pending}
                  className="border border-border-strong px-2 py-1 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              {progress > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleResetProgress}
                  disabled={pending}
                  className="block w-full px-3 py-2 text-left text-sm hover:underline disabled:opacity-50"
                >
                  Reset progress
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => setConfirming(true)}
                className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:underline"
              >
                Delete article
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
