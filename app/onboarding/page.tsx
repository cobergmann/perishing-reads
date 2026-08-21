import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/profile";
import { checkUsernameAvailable } from "@/app/auth/actions";
import { UsernameField } from "@/app/signup/username-field";
import { completeProfile } from "./actions";

function splitName(value: string): [string, string] {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ["", ""];
  return [parts[0], parts.slice(1).join(" ")];
}

// Left deliberately blocking, unlike the other routes. Both redirects below
// have to resolve before any HTML goes out: once a Suspense boundary has
// flushed the shell the response is committed to 200, and redirect() can
// only be honoured as a client-side hop after paint. A one-time page is
// worth a slower first paint to keep the redirect a real 307.
export default async function OnboardingPage(props: PageProps<"/onboarding">) {
  const sp = await props.searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims?.sub) {
    redirect("/login");
  }

  const existingProfile = await getProfile(claims.sub);
  if (existingProfile) {
    redirect("/");
  }

  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const [fallbackFirst, fallbackLast] = splitName(
    (meta.full_name as string) || (meta.name as string) || "",
  );
  const defaultFirstName = (meta.first_name as string) || (meta.given_name as string) || fallbackFirst;
  const defaultLastName = (meta.last_name as string) || (meta.family_name as string) || fallbackLast;

  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Complete your profile</h1>
        <p className="mt-1 text-sm text-muted">
          Just a couple more details before you get started.
        </p>
      </div>

      {error && (
        <p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <form action={completeProfile} className="space-y-4">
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
              defaultValue={defaultFirstName}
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
              defaultValue={defaultLastName}
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
            />
          </div>
        </div>
        <UsernameField checkAvailability={checkUsernameAvailable} />
        <button
          type="submit"
          className="w-full border border-foreground bg-foreground px-4 py-2 text-sm text-background"
        >
          Continue
        </button>
      </form>
    </div>
  );
}
