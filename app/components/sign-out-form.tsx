"use client";

import { signOut } from "@/app/auth/actions";
import { purgeAccount } from "@/lib/local/store";
import { forgetRememberedAccount } from "@/lib/supabase/client";

// Signing out has to take this account's local copy with it. The server drops
// the session, but IndexedDB belongs to the browser, and on a shared device
// the next person to sit down is a different reader.

// A purge is a database deletion, and a deletion blocks — rather than fails —
// while another tab still has the database open. That other tab will be
// signed out too the moment it navigates, so the block clears on its own; but
// it does not clear now, and sign-out is not allowed to hang waiting for it.
// So the wait is bounded and signing out proceeds either way: an account that
// is not signed in cannot reach its data through the app, and the copy is
// deleted the next time this one signs out without a second tab holding on.
const PURGE_TIMEOUT_MS = 3_000;

async function purgeWithoutBlockingSignOut(userId: string) {
  // Forgotten first, and unconditionally: it is the pointer the reader uses
  // to find its own store while the session is expired, so leaving it behind
  // would outlast the data it names.
  forgetRememberedAccount();
  try {
    await Promise.race([
      purgeAccount(userId),
      new Promise((resolve) => setTimeout(resolve, PURGE_TIMEOUT_MS)),
    ]);
  } catch {
    // A browser refusing IndexedDB entirely (private mode in some browsers,
    // storage disabled) means there was nothing stored to purge. Never a
    // reason to keep someone signed in.
  }
}

export function SignOutForm({ userId }: { userId: string }) {
  return (
    <form
      action={async () => {
        await purgeWithoutBlockingSignOut(userId);
        await signOut();
      }}
    >
      <button
        type="submit"
        role="menuitem"
        className="block w-full px-3 py-2 text-left text-sm text-foreground hover:bg-border/40"
      >
        Sign out
      </button>
    </form>
  );
}
