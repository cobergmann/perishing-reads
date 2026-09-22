import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { SkeletonBlock, SkeletonRows } from "@/app/components/skeleton";
import { requireUserId } from "@/lib/supabase/dal";
import { stringArrayParam, stringParam, withParams } from "@/lib/search-params";
import { PageHeading } from "@/app/components/ui";
import { liveTagsForUser, tagFilterOptions } from "@/lib/tag-queries";
import { TAG_PARAM } from "@/lib/tag-filter";
import { TagFilterRow } from "@/app/components/tag-filter-row";
import { AuthorFilter, SortControl } from "@/app/components/library-controls";
import { LibraryRow, type LibraryItem } from "@/app/components/library-row";
import {
  FINISHED_PARAM,
  SORT_PARAM,
  orderLibrary,
  parseSort,
  splitShelves,
} from "@/lib/library-view";
import type { TagOption } from "@/lib/tags";

// The heading and the Add link know nothing about the user, so they render
// into the static shell. Reading searchParams or hitting the database up here
// would make the whole page dynamic and there'd be nothing left to paint
// early — hence the split into <LibraryContent>.
export default function LibraryPage(props: PageProps<"/">) {
  return (
    <div className="space-y-8">
      <PageHeading title="Library">
        Everything you&rsquo;ve brought in to read.
      </PageHeading>

      <Suspense fallback={<LibrarySkeleton />}>
        <LibraryContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div className="space-y-8">
      <div className="animate-pulse border-b border-border pb-6">
        <SkeletonBlock className="h-9 w-full" />
      </div>
      <SkeletonRows />
    </div>
  );
}

async function LibraryContent({
  searchParams,
}: {
  searchParams: PageProps<"/">["searchParams"];
}) {
  const userId = await requireUserId();
  const sp = await searchParams;
  const sort = parseSort(stringParam(sp, SORT_PARAM));
  const author = stringParam(sp, "author");
  const tagIds = stringArrayParam(sp, TAG_PARAM);
  const finishedOpen = stringParam(sp, FINISHED_PARAM) === "1";

  const [items, authors, tags] = await Promise.all([
    prisma.item.findMany({
      where: {
        AND: [
          { userId },
          author ? { authors: { some: { name: author } } } : {},
          tagIds.length > 0 ? { tags: { some: { id: { in: tagIds } } } } : {},
        ],
      },
      include: {
        authors: true,
        tags: { orderBy: { name: "asc" } },
        _count: { select: { highlights: true } },
      },
      // The order the page actually shows is decided in lib/library-view.ts,
      // which also has to split the rows across shelves. This is here so the
      // rows arrive in a fixed order rather than the database's own, which is
      // what the sort's tiebreak then agrees with.
      orderBy: { createdAt: "desc" },
    }),
    prisma.author.findMany({
      where: { items: { some: { userId } } },
      orderBy: { name: "asc" },
    }),
    liveTagsForUser(userId),
  ]);

  // Resolves what the address is actually filtering by — including a tag
  // that has been archived since, and counting any that no longer exist.
  // Without this the library simply came back narrowed, or empty, with
  // nothing on screen saying why.
  const tagFilter = await tagFilterOptions(userId, tagIds, tags);

  const shelves = splitShelves(orderLibrary(items, sort));
  const hasFilters = Boolean(author) || tagIds.length > 0;

  return (
    <div className="space-y-8">
      {/* Everything that narrows the library, under one label and nothing
          else: the author dropdown and the tag chips answer the same
          question, and the sort — which answers a different one — is further
          down, on the list it orders. */}
      <div className="space-y-3 border-b border-border pb-6 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-muted">Filter</span>

          <AuthorFilter params={sp} author={author} authors={authors} />

          {tagFilter.options.length > 0 && (
            <TagFilterRow
              tags={tagFilter.options}
              selectedIds={tagIds}
              params={sp}
              label={null}
            />
          )}

          {hasFilters && (
            <Link
              href={withParams(sp, { author: null, [TAG_PARAM]: null })}
              className="text-muted underline underline-offset-2"
            >
              Clear filters
            </Link>
          )}
        </div>

        {tagFilter.unknown > 0 && (
          <p className="text-muted">
            {tagFilter.unknown === 1
              ? "One tag in this filter no longer exists"
              : `${tagFilter.unknown} tags in this filter no longer exist`}
            , so nothing can match it.{" "}
            <Link href="/" className="underline underline-offset-2">
              Clear the filter
            </Link>
            .
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted">
          {hasFilters ? (
            "Nothing matches those filters."
          ) : (
            <>
              Nothing here yet —{" "}
              <Link href="/add" className="underline underline-offset-2">
                add something to read
              </Link>
              .
            </>
          )}
        </p>
      ) : (
        <div className="space-y-6">
          {/* What the filter did, and how the library is ordered — one line,
              sitting on the list rather than among the controls that narrow
              it. The count is of everything that matches, which is not
              always what is on screen, so it says how many of them are put
              away behind the finished shelf. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span className="text-muted">
              {items.length === 1 ? "1 article" : `${items.length} articles`}
              {!finishedOpen &&
                shelves.finished.length > 0 &&
                ` · ${shelves.finished.length} finished`}
            </span>

            <SortControl params={sp} sort={sort} />
          </div>

          <div className="space-y-10">
            {/* Reading now comes first and is never collapsed: it is the
                shortest shelf and the only one with a question attached to it.
                Everything else on the page is something to start; this is the
                thing already started. */}
            <Shelf
              title="Reading now"
              hint="Pick up where you left off."
              items={shelves.reading}
              tags={tags}
            />

            {/* Below what is being read, not above it: these are the things
                ready to be picked up, and reading them as "next" only works if
                "now" is on screen first. */}
            <Shelf title="Ready to read" items={shelves.ready} tags={tags} />

            {/* Finished is behind a click rather than simply last. A library
                that is mostly read is mostly scrolling past what is read, and
                the shelf is still one link away when what's wanted is the thing
                from last month rather than the thing for tonight. */}
            {shelves.finished.length > 0 && (
              <div className="space-y-4">
                <p className="text-sm">
                  <Link
                    href={withParams(sp, {
                      [FINISHED_PARAM]: finishedOpen ? null : "1",
                    })}
                    // The shelf is an expander, not a destination: everything
                    // above this link is unchanged by opening it, so the reader
                    // should be looking at the same thing afterwards. Left to
                    // itself Next scrolls to the top of the page whenever the
                    // page element is out of view — which, by the time this
                    // link has been scrolled down to, it always is.
                    scroll={false}
                    className="text-muted underline underline-offset-2"
                  >
                    {finishedOpen
                      ? "Hide finished"
                      : `Show finished (${shelves.finished.length})`}
                  </Link>
                </p>

                {finishedOpen && (
                  <Shelf title="Finished" items={shelves.finished} tags={tags} />
                )}
              </div>
            )}

            {shelves.reading.length === 0 && shelves.ready.length === 0 && (
              <p className="text-sm text-muted">
                Nothing waiting — everything here has been read.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * One shelf of the library, headed and counted.
 *
 * Renders nothing when empty. An empty shelf says only that the reader has
 * nothing in that state, which the absence of the heading already says —
 * and three standing headings above one item would bury it.
 */
function Shelf({
  title,
  hint,
  items,
  tags,
}: {
  title: string;
  /** A line under the heading, for a shelf whose point isn't self-evident. */
  hint?: string;
  items: LibraryItem[];
  tags: TagOption[];
}) {
  if (items.length === 0) return null;

  return (
    <section>
      <div className="flex items-baseline gap-2 border-b border-border pb-2">
        <h2 className="text-sm font-medium tracking-wide uppercase">{title}</h2>
        <span className="text-sm text-muted">{items.length}</span>
        {hint && <span className="ml-auto text-xs text-muted">{hint}</span>}
      </div>

      <ul className="divide-y divide-border">
        {items.map((item) => (
          <LibraryRow key={item.id} item={item} tags={tags} />
        ))}
      </ul>
    </section>
  );
}
