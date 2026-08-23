"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Library" },
  { href: "/add", label: "Add" },
  { href: "/highlights", label: "Highlights" },
  { href: "/account", label: "Account" },
] as const;

// Bottom tab bar shown below sm: in place of the top nav's links, which are
// hidden at that width (see nav.tsx). Height plus the safe-area inset is
// mirrored in the root layout's bottom padding so page content never sits
// under it.
export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-background pb-[env(safe-area-inset-bottom)] sm:hidden"
      aria-label="Primary"
    >
      {TABS.map((tab) => {
        const active =
          tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`flex h-14 flex-1 items-center justify-center text-xs ${
              active
                ? "text-foreground underline underline-offset-4"
                : "text-muted"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNavFallback() {
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 h-14 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] sm:hidden"
      aria-hidden
    />
  );
}
