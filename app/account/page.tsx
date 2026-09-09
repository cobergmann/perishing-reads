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
import { getReadingSpeed } from "@/lib/reading-stats";
import { describeConfidenceGap, formatDuration } from "@/lib/reading-speed";
import { DownloadsSection } from "./downloads-section";
import { checkUsernameAvailableForAccount, updateAccount } from "./actions";

export default function AccountPage(props: PageProps<"/account">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <PageHeading title="Account">Your account details.</PageHeading>

      <Suspense fallback={<AccountSkeleton />}>
        <AccountForm searchParams={props.searchParams} />
      </Suspense>

      <Suspense fallback={<SkeletonBlock className="h-24 w-full" />}>
        <ReadingSpeedSection />
      </Suspense>

      <DownloadsSection />
    </div>
  );
}

// The only place the estimate's machinery is visible. Everywhere else it
// either shows a time or shows nothing at all, so without this there is no
// way to tell that a missing estimate is the rule working rather than the
// feature failing.
async function ReadingSpeedSection() {
  const userId = await requireUserId();
  const speed = await getReadingSpeed(userId);
  const gap = describeConfidenceGap(speed);

  return (
    <section className="space-y-2 border-t border-border pt-6">
      <h2 className="text-sm text-muted">Reading speed</h2>
      {speed.confident && speed.wpm !== null ? (
        <>
          <p className="font-reading text-lg">
            {speed.wpm} words a minute
          </p>
          <p className="text-sm text-muted">
            Measured over your last {speed.sessions} reading{" "}
            {speed.sessions === 1 ? "session" : "sessions"}. Your library shows
            an estimate for each unread item — a 1,000-word article comes out
            at about {formatDuration(1000 / speed.wpm)}.
          </p>
        </>
      ) : (
        <>
          <p className="font-reading text-lg text-muted">Not yet known</p>
          <p className="text-sm text-muted">
            Reading-time estimates stay hidden until your own history can
            support one. {gap}
          </p>
        </>
      )}
    </section>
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
