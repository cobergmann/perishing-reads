import { Suspense } from "react";
import { getClaims, requireUserId } from "@/lib/supabase/dal";
import { getProfile } from "@/lib/profile";
import { SkeletonBlock } from "@/app/components/skeleton";
import { UsernameField } from "@/app/signup/username-field";
import { signOut } from "@/app/auth/actions";
import { checkUsernameAvailableForAccount, updateAccount } from "./actions";

export default function AccountPage(props: PageProps<"/account">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Account</h1>
        <p className="mt-1 text-sm text-muted">Your account details.</p>
      </div>

      <Suspense fallback={<AccountSkeleton />}>
        <AccountForm searchParams={props.searchParams} />
      </Suspense>

      {/* Reachable from the top nav's profile menu at sm: and up, but that
          menu is hidden below sm: in favour of the bottom tab bar — this is
          the only way to sign out on mobile, so it doesn't wait on the
          account-data Suspense boundary above. */}
      <div className="border-t border-border pt-6">
        <form action={signOut}>
          <button
            type="submit"
            className="w-full border border-border-strong px-4 py-2 text-sm"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

function AccountSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-hidden>
      <div className="flex gap-4">
        <SkeletonBlock className="h-16 flex-1" />
        <SkeletonBlock className="h-16 flex-1" />
      </div>
      <SkeletonBlock className="h-16 w-full" />
      <SkeletonBlock className="h-16 w-full" />
      <SkeletonBlock className="h-10 w-full" />
    </div>
  );
}

async function AccountForm({
  searchParams,
}: {
  searchParams: PageProps<"/account">["searchParams"];
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const success = sp.success === "1";

  const userId = await requireUserId();
  // getClaims() is already resolved by the nav above, so this is free — and
  // the profile read is the same cached call the nav made.
  const [claims, profile] = await Promise.all([getClaims(), getProfile(userId)]);

  return (
    <>
      {error && (
        <p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {success && (
        <p className="border border-success bg-success-bg px-3 py-2 text-sm text-success">
          Account updated.
        </p>
      )}

      <form action={updateAccount} className="space-y-4">
        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="firstName" className="block text-sm text-muted">
              First name
            </label>
            <input
              id="firstName"
              name="firstName"
              type="text"
              required
              defaultValue={profile?.firstName ?? ""}
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="lastName" className="block text-sm text-muted">
              Last name
            </label>
            <input
              id="lastName"
              name="lastName"
              type="text"
              required
              defaultValue={profile?.lastName ?? ""}
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
            />
          </div>
        </div>
        <UsernameField
          initialValue={profile?.username ?? ""}
          checkAvailability={checkUsernameAvailableForAccount}
        />
        <div>
          <p className="block text-sm text-muted">Email</p>
          <p className="mt-1 px-3 py-2 text-sm text-muted">{claims?.email ?? "—"}</p>
        </div>
        <button
          type="submit"
          className="w-full border border-foreground bg-foreground px-4 py-2 text-sm text-background"
        >
          Save changes
        </button>
      </form>
    </>
  );
}
