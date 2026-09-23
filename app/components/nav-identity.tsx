"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isPublicRoute } from "@/lib/routes";
import { useEffect, useState } from "react";
import { getNavIdentity, type NavIdentity } from "@/app/auth/identity";
import { currentAccountId } from "@/lib/supabase/client";
import { readIdentity, saveIdentity } from "@/lib/local/store";
import { sweepOtherAccounts } from "@/lib/local/device";
import { NavLinks, ProfileMenu } from "./nav-user";


// Who the header says you are, decided in the browser rather than on the
// server.
//
// The whole of it — signed in or not, and if so under what name — used to be
// resolved during the render and passed down as props, which meant every page
// in the app carried the account's email, username and id in its HTML. A
// service worker cache is keyed by URL and nothing else, so caching any of
// those pages would have shown the next person to use the device the previous
// reader's name. Now the pages are the same for everybody and this fills
// itself in afterwards.
//
// It resolves from the local store first so a reader who has been here before
// sees their own initials immediately, and so the header still knows them
// with no network at all.

type State =
  | { status: "unknown" }
  | { status: "signedOut" }
  | { status: "signedIn"; userId: string; identity: NavIdentity | null };

/**
 * Just whether anybody is signed in, and who. Reads storage rather than the
 * network, so it costs nothing and answers offline.
 */
function useAccountId(): string | null | undefined {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    currentAccountId().then((id) => {
      if (!cancelled) setUserId(id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return userId;
}

function useAccount(): State {
  const userId = useAccountId();
  const [identity, setIdentity] = useState<NavIdentity | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    // Once, on load, now that the app knows whose device this is: clear out
    // any account that is not this one. Sign-out does this for the account
    // signing out, but only if sign-out happens and only if no other tab is
    // holding the database open — an expired session, or cookies cleared from
    // the browser's settings, never runs it at all.
    void sweepOtherAccounts(userId);

    (async () => {
      const stored = await readIdentity(userId);
      if (cancelled) return;
      if (stored) setIdentity(stored);

      try {
        const fresh = await getNavIdentity();
        if (cancelled) return;
        if (!fresh) {
          // The session ended while the page was open. Whatever is stored
          // belongs to an account that is no longer signed in here.
          setSignedOut(true);
          return;
        }
        await saveIdentity(userId, fresh);
        if (cancelled) return;
        setIdentity(fresh);
      } catch {
        // No network. The stored identity, if there was one, stands.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (userId === undefined) return { status: "unknown" };
  if (!userId || signedOut) return { status: "signedOut" };
  return { status: "signedIn", userId, identity };
}

// Same height and shape as the avatar it becomes, so resolving the account
// cannot reflow the header — the row is pinned to h-11 for the same reason.
function AvatarPlaceholder() {
  return (
    <div
      className="h-11 w-11 shrink-0 rounded-full border border-border"
      aria-hidden
    />
  );
}

export function NavIdentity() {
  const state = useAccount();
  const pathname = usePathname();

  if (state.status === "unknown") return <AvatarPlaceholder />;

  if (state.status === "signedOut") {
    // Only where being signed out is possible. Everywhere else the proxy has
    // already turned a request without a session into a redirect to /login
    // (see lib/routes.ts), so this page existing is itself proof of one, and
    // a browser-side lookup coming back empty means the lookup failed — a
    // cookie rotated under it, a restored page asking before the session was
    // there. Offering "Sign in" then is the app contradicting itself, on top
    // of a reader's own library, and the link goes to a /login that bounces
    // straight back. The placeholder says the name is not known yet, which is
    // the truth.
    if (!isPublicRoute(pathname)) return <AvatarPlaceholder />;

    return (
      <Link
        href="/login"
        className="border border-border-strong px-3 py-1 text-foreground hover:bg-foreground hover:text-background transition-colors"
      >
        Sign in
      </Link>
    );
  }

  // Signed in, but nothing stored and the fetch has not landed yet. The links
  // are safe to show — they are the same for every account — while the avatar
  // waits for a name to put in it.
  if (!state.identity) {
    return (
      <>
        <NavLinks />
        <AvatarPlaceholder />
      </>
    );
  }

  return (
    <>
      <NavLinks />
      <ProfileMenu userId={state.userId} {...state.identity} />
    </>
  );
}
