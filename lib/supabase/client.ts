import { createBrowserClient } from "@supabase/ssr";

// The browser's own view of who is signed in.
//
// Everything on the server reads the session from the request. The reader
// cannot: it has to know which account's local store to open before — and
// eventually without — talking to a server at all.

let client: ReturnType<typeof createBrowserClient> | null = null;

export function supabaseBrowser() {
  client ??= createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
  return client;
}

// The last account known to be signed in here, kept outside the session
// because the session expires and the answer does not.
//
// getSession() reads from storage rather than the network, but an expired
// access token makes it attempt a refresh, and offline that refresh fails and
// takes the session with it. A reader who has been on a plane longer than the
// token's lifetime would then have no id, and no id means no local store to
// read — the app would forget which downloads were theirs at exactly the
// moment it is supposed to be useful. So the id is remembered separately, and
// forgotten by the same sign-out that deletes the data it names.
const LAST_ACCOUNT_KEY = "perishing-reads:last-account";

function rememberAccount(userId: string): void {
  try {
    localStorage.setItem(LAST_ACCOUNT_KEY, userId);
  } catch {
    // Storage disabled. The session still answers while it is valid, which is
    // every case except the expired-and-offline one this exists for.
  }
}

export function forgetRememberedAccount(): void {
  try {
    localStorage.removeItem(LAST_ACCOUNT_KEY);
  } catch {
    // Nothing was remembered.
  }
}

function rememberedAccount(): string | null {
  try {
    return localStorage.getItem(LAST_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

/**
 * The signed-in account's id, or null if nobody is.
 *
 * Prefers the live session and falls back to what was last remembered, so
 * this keeps answering while offline.
 */
export async function currentAccountId(): Promise<string | null> {
  try {
    const { data } = await supabaseBrowser().auth.getSession();
    const id = data.session?.user.id ?? null;
    if (id) {
      rememberAccount(id);
      return id;
    }

    // A definitive "nobody" — asked, and answered. The remembered id must not
    // stand in for that, or a session ending any way other than by signing
    // out (an expiry, cleared cookies) would leave the header showing the
    // last reader's name to whoever is sitting there now. Before the header
    // was resolved in the browser the server answered this and no such window
    // existed; this is what keeps it closed.
    //
    // Only while online, though. Offline the same empty answer means the
    // token expired and the refresh could not reach anyone to ask, which is
    // precisely the case the remembered id exists for.
    if (navigator.onLine) {
      forgetRememberedAccount();
      return null;
    }
  } catch {
    // Could not ask at all — fall through to what we remember.
  }
  return rememberedAccount();
}
