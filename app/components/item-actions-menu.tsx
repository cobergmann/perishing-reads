"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteItem } from "@/app/actions";
import { resetProgress } from "@/app/items/[id]/actions";
import { useDismissable } from "@/lib/use-dismissable";
import { BUTTON_DANGER, BUTTON_SECONDARY } from "./ui";
import { DownloadControl } from "./download-control";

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

  const close = useCallback(() => {
    setOpen(false);
    setConfirming(false);
  }, []);
  useDismissable(open, containerRef, close);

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
                  className={`px-2 py-1 text-xs ${BUTTON_DANGER}`}
                >
                  {pending ? "Deleting…" : "Delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={pending}
                  className={`px-2 py-1 text-xs ${BUTTON_SECONDARY}`}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <DownloadControl itemId={itemId} onDone={close} />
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
                className="block w-full px-3 py-2 text-left text-sm text-danger hover:underline"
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
