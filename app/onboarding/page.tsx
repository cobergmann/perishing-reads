import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/profile";
import { checkUsernameAvailable } from "@/app/auth/actions";
import { UsernameField } from "@/app/signup/username-field";
import {
  Banner,
  BUTTON_PRIMARY,
  NameFields,
  PageHeading,
} from "@/app/components/ui";
import { stringParam } from "@/lib/search-params";
import { completeProfile } from "./actions";

function splitName(value: string): [string, string] {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ["", ""];
  return [parts[0], parts.slice(1).join(" ")];
}

// A name the identity provider gave us, under whichever of its several
// spellings this one uses.
function metadataName(
  meta: Record<string, unknown>,
  ...keys: string[]
): string {
  for (const key of keys) {
    const value = meta[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

// Left deliberately blocking, unlike the other routes. Both redirects below
// have to resolve before any HTML goes out: once a Suspense boundary has
// flushed the shell the response is committed to 200, and redirect() can
// only be honoured as a client-side hop after paint. A one-time page is
// worth a slower first paint to keep the redirect a real 307.
export default async function OnboardingPage(props: PageProps<"/onboarding">) {
  const error = stringParam(await props.searchParams, "error");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims?.sub) {
    redirect("/signup");
  }

  const existingProfile = await getProfile(claims.sub);
  if (existingProfile) {
    redirect("/");
  }

  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const [fallbackFirst, fallbackLast] = splitName(
    metadataName(meta, "full_name", "name"),
  );

  return (
    <div className="mx-auto max-w-sm space-y-8">
      <PageHeading title="Complete your profile">
        Just a couple more details before you get started.
      </PageHeading>

      {error && <Banner>{error}</Banner>}

      <form action={completeProfile} className="space-y-4">
        <NameFields
          firstName={metadataName(meta, "first_name", "given_name") || fallbackFirst}
          lastName={metadataName(meta, "last_name", "family_name") || fallbackLast}
        />
        <UsernameField checkAvailability={checkUsernameAvailable} />
        <button type="submit" className={`w-full px-4 py-2 text-sm ${BUTTON_PRIMARY}`}>
          Continue
        </button>
      </form>
    </div>
  );
}
