import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/dal";
import { getProfile } from "@/lib/profile";
import { UsernameField } from "@/app/signup/username-field";
import { checkUsernameAvailableForAccount, updateAccount } from "./actions";

export default async function AccountPage(props: PageProps<"/account">) {
  const sp = await props.searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const success = sp.success === "1";

  const userId = await requireUserId();
  const [supabase, profile] = await Promise.all([createClient(), getProfile(userId)]);
  const { data } = await supabase.auth.getClaims();

  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Account</h1>
        <p className="mt-1 text-sm text-muted">Your account details.</p>
      </div>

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
          <p className="mt-1 px-3 py-2 text-sm text-muted">{data?.claims?.email ?? "—"}</p>
        </div>
        <button
          type="submit"
          className="w-full border border-foreground bg-foreground px-4 py-2 text-sm text-background"
        >
          Save changes
        </button>
      </form>
    </div>
  );
}
