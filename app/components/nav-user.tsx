"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/auth/actions";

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

// The reader page has its own header (title, author, progress) and the
// bottom tab bar's Library tab already gets you back out — the top nav
// above it is pure duplication while reading on a screen that's short on
// vertical space to begin with, so it hides there below sm:. Desktop always
// shows it: there's no bottom tab bar to fall back on there, and the extra
// row doesn't compete with anything for space the way it does on mobile.
export function HeaderShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hideOnMobile = pathname.startsWith("/items/");

  return (
    <header
      className={`sticky top-0 z-30 border-b border-border bg-background ${
        hideOnMobile ? "hidden sm:block" : ""
      }`}
    >
      {children}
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
