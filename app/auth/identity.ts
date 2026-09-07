"use server";

import { getProfile } from "@/lib/profile";
import { getClaims } from "@/lib/supabase/dal";

// Who is signed in, as the nav needs to show them.
//
// This used to be read on the server and passed into the header as props,
// which put the account's email, username and id into the HTML of every page
// in the app. That is fine until a service worker caches one of those pages:
// a Cache Storage entry is keyed by URL and nothing else, so the next person
// to open the browser on that device would have been greeted by the previous
// reader's name (see lib/sw.ts).
//
// So the pages are identical for everybody now, and this is fetched into them
// afterwards by whoever is actually signed in.

export type NavIdentity = {
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
};

/** Null when nobody is signed in. */
export async function getNavIdentity(): Promise<NavIdentity | null> {
  const claims = await getClaims();
  const email = claims?.email;
  const userId = claims?.sub;
  if (typeof email !== "string" || typeof userId !== "string") return null;

  const profile = await getProfile(userId);
  return {
    email,
    username: profile?.username ?? null,
    firstName: profile?.firstName ?? null,
    lastName: profile?.lastName ?? null,
  };
}
