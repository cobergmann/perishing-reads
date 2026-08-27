import { PageHeading } from "@/app/components/ui";
import { RetryButton } from "./retry-button";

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

      {/* Deliberately promises nothing about downloaded reads: none exist
          yet. This paragraph is where that sentence goes once they do — until
          then, saying it would be a lie told at the exact moment the reader
          is least able to check it. */}
      <p className="text-sm text-muted">
        Your library and your highlights are safe. They&rsquo;ll be here when
        you have a connection again.
      </p>

      <RetryButton />
    </div>
  );
}
