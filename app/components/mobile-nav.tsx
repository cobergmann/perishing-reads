"use client";

import { OfflineLink } from "./offline-link";
import { usePathname } from "next/navigation";
import { bottomNavOpen, hasBottomNav } from "@/lib/routes";

const SIDE_TABS = [
  { href: "/", label: "Library" },
  { href: "/highlights", label: "Highlights" },
] as const;

// Bottom tab bar shown below sm: in place of the top nav's links, which
// hide themselves at that width (see nav-user.tsx) — Account isn't here
// since ProfileMenu (top-right) stays visible at every width instead.
//
// The bottom row of the app shell (see lib/scroll-root.ts): a real row
// under the scroller rather than a `fixed` overlay, so it occupies its own
// space — page content can't run under it, and it can't be left behind
// mid-scroll the way iOS leaves fixed elements behind.
export function MobileNav() {
  const pathname = usePathname();

  // Whether anybody is signed in is not asked here, and deliberately: the
  // route already answers it (see lib/routes.ts). Asking the browser instead
  // is what used to make the bar vanish outright.
  if (!hasBottomNav(pathname)) return null;

  // Reading keeps the bar mounted and slides it away instead (the .bottom-nav
  // rules in globals.css). Unmounting it would be the abrupt version, and it
  // is also what lets the bar slide back up on the way out of an article,
  // since a transition needs both ends of it to exist.
  const open = bottomNavOpen(pathname);

  return (
    <nav
      data-open={open}
      // Off the screen, so out of the tab order and out of the accessibility
      // tree with it — the tabs are not reachable just because they are still
      // in the page for the animation's sake.
      inert={!open}
      className="bottom-nav relative z-30 flex shrink-0 items-center border-t border-border bg-background pb-[env(safe-area-inset-bottom)] sm:hidden"
      aria-label="Primary"
    >
      <SideTab {...SIDE_TABS[0]} active={pathname === "/"} />

      {/* Raised and filled, like a camera-app or Instagram post button —
          creating something new is the one action worth visually
          outranking plain navigation. */}
      <OfflineLink
        href="/add"
        aria-label="Add something to read"
        className="flex flex-1 items-center justify-center"
      >
        <span className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full border border-border-strong bg-foreground text-2xl leading-none text-background shadow-[0_2px_8px_rgba(0,0,0,0.25)]">
          +
        </span>
      </OfflineLink>

      <SideTab
        {...SIDE_TABS[1]}
        active={pathname.startsWith(SIDE_TABS[1].href)}
      />
    </nav>
  );
}

function SideTab({
  href,
  label,
  active,
}: {
  href: string;
  label: string;
  active: boolean;
}) {
  return (
    <OfflineLink
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-14 flex-1 items-center justify-center text-xs ${
        active ? "text-foreground underline underline-offset-4" : "text-muted"
      }`}
    >
      {label}
    </OfflineLink>
  );
}
