"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { authCounterpart, isPublicRoute } from "@/lib/routes";
import { useEffect, useState } from "react";
import { getNavIdentity } from "@/app/auth/identity";
import { currentAccountId } from "@/lib/supabase/client";
import { readIdentity, saveIdentity } from "@/lib/local/store";
import { sweepOtherAccounts } from "@/lib/local/device";
import {
  accountState,
  type AccountState,
  type ResolvedAccount,
} from "@/lib/nav-account";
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

/**
 * Just whether anybody is signed in, and who. Reads storage rather than the
 * network, so it costs nothing and answers offline.
 *
 * Re-read on every navigation, because signing in does not remount this.
 * Sign-in, sign-up and sign-out all happen in server actions that end in a
 * `redirect`, and that redirect is a client-side navigation: the layout — and
 * this component with it — stays mounted across it. Resolved once on mount,
 * the header would keep the answer it got on the sign-in page. A browser that
 * has been signed in here before hides this, since the answer it kept is
 * already the right one; a browser that has not — a fresh profile, incognito,
 * a preview deployment — is left with no name in the header at all until the
 * page is reloaded by hand.
 *
 * Watching the Supabase client instead would not catch it. The session was
 * created on the server and arrived as a cookie on the action's response;
 * nothing in the browser observes that write, so no auth-state event is
 * emitted for it. A navigation is the one thing that reliably does happen,
 * and `getSession` re-reads the cookie on every call rather than trusting a
 * session it already holds, so the answer is current in both directions —
 * signing in and signing out.
 *
 * It is also the retry a lookup that comes back empty never had. The tab bar
 * stopped asking this question for that reason (see lib/routes.ts); the name
 * in the header has to ask it, since a path is not somebody's name, so here
 * the answer is re-fetched rather than relied on first time.
 */
function useAccountId(): string | null | undefined {
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    currentAccountId().then((id) => {
      if (!cancelled) setUserId(id);
    });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return userId;
}

function useAccount(): AccountState {
  const userId = useAccountId();
  // Tagged with the account it describes rather than held loose, so the
  // previous reader's name and the previous reader's "signed out" cannot
  // outlive the id they were fetched for — see lib/nav-account.ts.
  const [resolved, setResolved] = useState<ResolvedAccount | null>(null);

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
      if (stored) setResolved({ userId, identity: stored, ended: false });

      try {
        const fresh = await getNavIdentity();
        if (cancelled) return;
        if (!fresh) {
          // The session ended while the page was open. Whatever is stored
          // belongs to an account that is no longer signed in here.
          setResolved({ userId, identity: null, ended: true });
          return;
        }
        await saveIdentity(userId, fresh);
        if (cancelled) return;
        setResolved({ userId, identity: fresh, ended: false });
      } catch {
        // No network. The stored identity, if there was one, stands.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return accountState(userId, resolved);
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
    // already turned a request without a session into a redirect to the
    // sign-up page (see lib/routes.ts), so this page existing is itself proof
    // of one, and a browser-side lookup coming back empty means the lookup
    // failed — a cookie rotated under it, a restored page asking before the
    // session was there. Offering a way in then is the app contradicting
    // itself, on top of a reader's own library, and the link goes to a page
    // that bounces straight back. The placeholder says the name is not known
    // yet, which is the truth.
    if (!isPublicRoute(pathname)) return <AvatarPlaceholder />;

    // Whichever of the two forms this page is not — see lib/routes.ts.
    const { href, label } = authCounterpart(pathname);

    return (
      <Link
        href={href}
        className="border border-border-strong px-3 py-1 text-foreground hover:bg-foreground hover:text-background transition-colors"
      >
        {label}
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
