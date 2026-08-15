import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/dal";
import { getProfile } from "@/lib/profile";

export default async function AccountPage() {
  const userId = await requireUserId();
  const [supabase, profile] = await Promise.all([createClient(), getProfile(userId)]);
  const { data } = await supabase.auth.getClaims();

  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Account</h1>
        <p className="mt-1 text-sm text-muted">Your account details.</p>
      </div>

      <div className="space-y-4">
        <div>
          <p className="text-sm text-muted">Name</p>
          <p className="mt-1 text-sm">
            {profile ? `${profile.firstName} ${profile.lastName}` : "—"}
          </p>
        </div>
        <div>
          <p className="text-sm text-muted">Username</p>
          <p className="mt-1 text-sm">{profile?.username ?? "—"}</p>
        </div>
        <div>
          <p className="text-sm text-muted">Email</p>
          <p className="mt-1 text-sm">{data?.claims?.email ?? "—"}</p>
        </div>
      </div>
    </div>
  );
}
