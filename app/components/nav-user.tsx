"use client";

import { OfflineLink } from "./offline-link";
import { useCallback, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { SignOutForm } from "./sign-out-form";
import { SyncStatus } from "./sync-status";
import { useDismissable } from "@/lib/use-dismissable";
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
  // Needed to name the local database this account's copy lives in, so
  // signing out can delete that one and leave any other account's alone.
  userId: string;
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
// The reader page has its own header (title, author), so the full nav row
// above it is duplication while reading on a screen that's short on
// vertical space to begin with: below sm: it gives way to a slim bar
// carrying the reading status and one way out. Desktop always shows the nav
// row — there's no bottom tab bar to fall back on there, and the extra row
// doesn't compete with anything for space the way it does on mobile.
//
// That way out is deliberately not left to the bottom tab bar. The bar is
// the last row of a shell sized to the viewport, so anything that makes the
// shell taller than the screen takes it away entirely — which is what an
// iOS Safari that misreports the viewport height does (see globals.css),
// and it leaves a reader in an article with no navigation at all. A link at
// the top of the reader can't be lost that way: the header is the one row
// that is on screen whatever the shell's height turns out to be.
export function HeaderShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reading = pathname.startsWith("/items/");

  return (
    <header className="relative z-30 shrink-0 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
      <div className={reading ? "hidden sm:block" : undefined}>{children}</div>
      {reading && (
        <>
          <div className="flex h-11 items-center justify-between gap-4 px-6 sm:hidden">
            <OfflineLink
              href="/"
              className="-ml-2 flex h-full items-center gap-1 px-2 text-sm text-muted hover:text-foreground"
            >
              <span aria-hidden>&lsaquo;</span> Library
            </OfflineLink>
            {/* Left empty for ProgressTracker to portal into. It is a node
                of its own rather than this row itself, so React never has
                to reconcile the portal's children against the link's. */}
            <div
              id={READER_STATUS_SLOT_ID}
              className="flex items-center gap-4"
            />
          </div>
          {/* Reserved whether or not anything fills it — a PDF has no
              scroll-depth progress, and the bar can be hidden — so the
              header doesn't change height under the reader. */}
          <div id={READING_PROGRESS_SLOT_ID} className="h-[3px]" />
        </>
      )}
      {/* Hangs off the bottom edge of the header instead of occupying a row
          of its own, so a device that is offline or owes the server
          something says so without the page below moving. This is the
          `relative` it positions against. */}
      <SyncStatus />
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
          <OfflineLink
            key={link.href}
            href={link.href}
            className={
              active
                ? "text-foreground underline underline-offset-4"
                : "text-muted hover:text-foreground"
            }
          >
            {link.label}
          </OfflineLink>
        );
      })}
    </div>
  );
}

export function ProfileMenu({
  userId,
  email,
  username,
  firstName,
  lastName,
}: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);
  useDismissable(open, containerRef, close);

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
          <OfflineLink
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="block px-3 py-2 text-sm text-foreground hover:bg-border/40"
          >
            Account
          </OfflineLink>
          <div className="border-t border-border" />
          <SignOutForm userId={userId} />
        </div>
      )}
    </div>
  );
}
