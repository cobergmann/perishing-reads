import Link from "next/link";
import { getProfile } from "@/lib/profile";
import { getClaims } from "@/lib/supabase/dal";
import { NavLinks, ProfileMenu, HeaderShell } from "./nav-user";
import { MobileNav } from "./mobile-nav";

// The header chrome needs nothing from Supabase or the database, so it must
// not sit behind the same await as the user's identity — that await used to
// live at the top of the root layout and held back the whole document,
// <head> included, until the profile query came back.
//
// The nav row is pinned to h-11 (the avatar's height — a 44px square, the
// minimum recommended touch target) so the header measures the same whether
// it is showing the fallback, the signed-in controls or the sign-in link.
// Resolving the boundary can't reflow the page below it.
export function Nav({ children }: { children: React.ReactNode }) {
  return (
    <HeaderShell>
      <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
        <Link
          href="/"
          className="text-sm font-medium tracking-[0.15em] uppercase"
        >
          Perishing Reads
        </Link>
        <nav className="flex h-11 items-center gap-6 text-sm">{children}</nav>
      </div>
    </HeaderShell>
  );
}

export function NavUserFallback() {
  return (
    <div
      className="h-11 w-11 shrink-0 rounded-full border border-border"
      aria-hidden
    />
  );
}

export async function NavUser() {
  const claims = await getClaims();
  const email = claims?.email ?? null;
  // Both are needed below, and a menu without an id could not tell sign-out
  // whose local copy to delete — so the absence of either is signed-out.
  const userId = typeof claims?.sub === "string" ? claims.sub : null;

  if (!email || !userId) {
    return (
      <Link
        href="/login"
        className="border border-border-strong px-3 py-1 text-foreground hover:bg-foreground hover:text-background transition-colors"
      >
        Sign in
      </Link>
    );
  }

  const profile = await getProfile(userId);

  return (
    <>
      <NavLinks />
      <ProfileMenu
        userId={userId}
        email={email}
        username={profile?.username ?? null}
        firstName={profile?.firstName ?? null}
        lastName={profile?.lastName ?? null}
      />
    </>
  );
}

// Below sm:, NavLinks hides itself (Library/Highlights/Add move into this
// bottom bar instead) while ProfileMenu/Sign-in stays visible up top at
// every width — this renders the bar alongside it. Gated on the same claims
// check as NavUser — a signed-out visitor only ever sees /login or /signup,
// which don't need it — and calling getClaims() again here is free, since
// Next dedupes it against NavUser's call within the same request.
export async function MobileNavGate() {
  const claims = await getClaims();
  if (!claims?.email) return null;
  return <MobileNav />;
}
