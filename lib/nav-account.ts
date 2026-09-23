import type { NavIdentity } from "@/app/auth/identity";

// The rule the header follows once it has asked who is signed in, kept apart
// from the asking so it can be read — and tested — on its own.

/**
 * What the header has learned about one account, carrying the account it
 * learned it about.
 */
export type ResolvedAccount = {
  userId: string;
  identity: NavIdentity | null;
  /** The server was asked, and answered that nobody is signed in. */
  ended: boolean;
};

export type AccountState =
  | { status: "unknown" }
  | { status: "signedOut" }
  | { status: "signedIn"; userId: string; identity: NavIdentity | null };

/**
 * The header's state, from the id the browser holds and whatever was last
 * resolved.
 *
 * The id moves while the page stays mounted — that is the whole point of
 * re-resolving it (see nav-identity.tsx) — so a previously resolved answer
 * has to be checked against the account it belongs to before it is believed.
 * Reading it as though it were about whoever is signed in now would show a
 * new reader the previous one's initials, and would hold a stale "nobody is
 * signed in" over an account that has just signed in.
 */
export function accountState(
  userId: string | null | undefined,
  resolved: ResolvedAccount | null,
): AccountState {
  if (userId === undefined) return { status: "unknown" };
  if (!userId) return { status: "signedOut" };

  const mine = resolved?.userId === userId ? resolved : null;
  if (mine?.ended) return { status: "signedOut" };
  return { status: "signedIn", userId, identity: mine?.identity ?? null };
}
