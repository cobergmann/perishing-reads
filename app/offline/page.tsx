import { PageHeading } from "@/app/components/ui";
import { RetryButton } from "./retry-button";
import { AvailableOffline } from "./available-offline";

// The service worker's fallback for a document request it could not fetch.
//
// It has to be renderable with no network and no session, which is why it is
// static and says nothing about the reader: it is precached once at build time
// and served to whoever asks. Anything account-specific here would be baked
// into a cache entry shared by every account on the device.
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <div className="space-y-6">
      <PageHeading title="You&rsquo;re offline">
        This page needs a connection, and there isn&rsquo;t one right now.
      </PageHeading>

      {/* Above the reassurance on purpose. This is where every offline tap
          lands, so for a reader who kept something it is not an error page —
          it is the only door to what they kept, and the door goes first. */}
      <AvailableOffline />

      <p className="text-sm text-muted">
        Your library and your highlights are safe. They&rsquo;ll be here when
        you have a connection again.
      </p>

      <RetryButton />
    </div>
  );
}
