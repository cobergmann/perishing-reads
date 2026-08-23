"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import {
  READER_STATUS_SLOT_ID,
  READING_PROGRESS_SLOT_ID,
} from "@/lib/reader-chrome";

const links = [
  { href: "/", label: "Library" },
  { href: "/add", label: "Add" },
  { href: "/highlights", label: "All Highlights" },
];

export type ProfileMenuProps = {
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
};

// The top of the app shell (see lib/scroll-root.ts): a static row above the
// scroller rather than a sticky overlay on top of it, so nothing can ever
// scroll underneath it. The safe-area padding matters on iOS, where
// viewportFit: "cover" puts the top of the page behind the status bar.
//
// The reader page has its own header (title, author) and the bottom tab
// bar's Library tab already gets you back out — the top nav above it is
// pure duplication while reading on a screen that's short on vertical space
// to begin with, so below sm: the nav row gives way to a slim bar carrying
// the reading status instead. Desktop always shows the nav row: there's no
// bottom tab bar to fall back on there, and the extra row doesn't compete
// with anything for space the way it does on mobile.
export function HeaderShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reading = pathname.startsWith("/items/");

  return (
    <header className="relative z-30 shrink-0 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
      <div className={reading ? "hidden sm:block" : undefined}>{children}</div>
      {reading && (
        <>
          <div
            id={READER_STATUS_SLOT_ID}
            className="flex h-11 items-center justify-end gap-4 px-6 sm:hidden"
          />
          {/* Reserved whether or not anything fills it — a PDF has no
              scroll-depth progress, and the bar can be hidden — so the
              header doesn't change height under the reader. */}
          <div id={READING_PROGRESS_SLOT_ID} className="h-[3px]" />
        </>
      )}
    </header>
  );
}

// Hidden below sm: — Library, Add and Highlights move into the bottom tab
// bar there instead (see mobile-nav.tsx); ProfileMenu stays visible at
// every width, unlike this.
export function NavLinks() {
  const pathname = usePathname();

  return (
    <div className="hidden items-center gap-6 sm:flex">
      {links.map((link) => {
        const active =
          link.href === "/"
            ? pathname === "/"
            : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={
              active
                ? "text-foreground underline underline-offset-4"
                : "text-muted hover:text-foreground"
            }
          >
            {link.label}
          </Link>
        );
      })}
    </div>
  );
}

export function ProfileMenu({
  email,
  username,
  firstName,
  lastName,
}: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const initials =
    firstName && lastName
      ? `${firstName[0]}${lastName[0]}`.toUpperCase()
      : email[0].toUpperCase();

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open profile menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-border-strong bg-background text-xs font-medium text-foreground hover:border-foreground"
      >
        {initials}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-2 w-56 border border-border-strong bg-background shadow-[0_4px_16px_rgba(0,0,0,0.12)]"
        >
          <div className="px-3 py-3">
            <p className="text-sm font-medium text-foreground">
              {username ?? "Account"}
            </p>
            <p className="mt-0.5 text-xs text-muted">{email}</p>
          </div>
          <div className="border-t border-border" />
          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="block px-3 py-2 text-sm text-foreground hover:bg-border/40"
          >
            Account
          </Link>
          <div className="border-t border-border" />
          <form action={signOut}>
            <button
              type="submit"
              role="menuitem"
              className="block w-full px-3 py-2 text-left text-sm text-foreground hover:bg-border/40"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
