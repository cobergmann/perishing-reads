import { SkeletonBlock } from "@/app/components/skeleton";

// Nothing on this page exists before the item is fetched — the title itself
// comes from the database — so there is no static markup to lift into the
// page component the way the library and highlights pages do. A loading file
// is the right boundary here: it lets the shell (and with it the stylesheet
// and script tags) go out while the query is still running.
//
// Trade-off worth knowing: once the shell has been sent the response is
// already committed to 200, so the notFound() in page.tsx for an item that
// doesn't exist renders the not-found UI under a 200 instead of a real 404.
// Every route in this app sits behind auth and is noindex to crawlers
// anyway, so the status code buys us nothing that the paint doesn't.
export default function Loading() {
  return (
    <article className="animate-pulse pb-32" aria-hidden>
      <header className="mb-10 border-b border-border pb-6">
        <SkeletonBlock className="h-9 w-3/4" />
        <SkeletonBlock className="mt-3 h-4 w-40" />
        <SkeletonBlock className="mt-3 h-3 w-28" />
      </header>

      <div className="space-y-4">
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-5/6" />
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-2/3" />
      </div>
    </article>
  );
}
