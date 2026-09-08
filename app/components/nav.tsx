import Link from "next/link";
import { HeaderShell } from "./nav-user";

// The header chrome needs nothing from Supabase or the database. It used to
// share a render with the user's identity, which is how that identity ended
// up in the HTML of every page; the identity now fills itself in from the
// browser (see nav-identity.tsx) and this is the static frame around it.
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
