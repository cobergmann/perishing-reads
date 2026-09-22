import { Suspense } from "react";
import { getClaims, requireUserId } from "@/lib/supabase/dal";
import { getProfile } from "@/lib/profile";
import { SkeletonBlock } from "@/app/components/skeleton";
import { UsernameField } from "@/app/signup/username-field";
import {
  Banner,
  BUTTON_PRIMARY,
  LABEL,
  NameFields,
  PageHeading,
} from "@/app/components/ui";
import { stringParam } from "@/lib/search-params";
import { DownloadsSection } from "./downloads-section";
import { TagsSection } from "./tags-section";
import { allTagsForUser } from "@/lib/tag-queries";
import { checkUsernameAvailableForAccount, updateAccount } from "./actions";

export default function AccountPage(props: PageProps<"/account">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <PageHeading title="Account">Your account details.</PageHeading>

      <Suspense fallback={<AccountSkeleton />}>
        <AccountForm searchParams={props.searchParams} />
      </Suspense>

      {/* Its own boundary: the tag list is a second round trip and has no
          business holding up the account form above it. */}
      <Suspense fallback={<SkeletonBlock className="h-24 w-full" />}>
        <TagsList />
      </Suspense>

      <DownloadsSection />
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
  const error = stringParam(sp, "error");
  const success = sp.success === "1";

  const userId = await requireUserId();
  // getClaims() is already resolved by the nav above, so this is free — and
  // the profile read is the same cached call the nav made.
  const [claims, profile] = await Promise.all([getClaims(), getProfile(userId)]);

  return (
    <>
      {error && <Banner>{error}</Banner>}
      {success && <Banner tone="success">Account updated.</Banner>}

      <form action={updateAccount} className="space-y-4">
        <NameFields
          firstName={profile?.firstName ?? ""}
          lastName={profile?.lastName ?? ""}
        />
        <UsernameField
          initialValue={profile?.username ?? ""}
          checkAvailability={checkUsernameAvailableForAccount}
        />
        <div>
          <p className={LABEL}>Email</p>
          <p className="mt-1 px-3 py-2 text-sm text-muted">{claims?.email ?? "—"}</p>
        </div>
        <button type="submit" className={`w-full px-4 py-2 text-sm ${BUTTON_PRIMARY}`}>
          Save changes
        </button>
      </form>
    </>
  );
}

async function TagsList() {
  const userId = await requireUserId();
  return <TagsSection tags={await allTagsForUser(userId)} />;
}
