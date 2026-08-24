"use client";

import { useEffect } from "react";

// A menu closes when you click away from it or press Escape. The profile
// menu and the library's per-item menu each carried their own copy of the
// pair of listeners; the popover in the reader has its own version with
// different rules (it survives Escape, which undoes a highlight instead) and
// is deliberately not folded in here.
export function useDismissable(
  open: boolean,
  ref: { current: HTMLElement | null },
  onDismiss: () => void,
) {
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) onDismiss();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onDismiss();
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, ref, onDismiss]);
}
