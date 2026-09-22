import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { SourceType } from "@prisma/client";
import { ItemActionsMenu } from "@/app/components/item-actions-menu";
import { DownloadedBadge } from "@/app/components/downloaded-badge";
import { SkeletonBlock, SkeletonRows } from "@/app/components/skeleton";
import { requireUserId } from "@/lib/supabase/dal";
import { SOURCE_LABELS, SOURCE_VALUES } from "@/lib/sources";
import { stringArrayParam, stringParam } from "@/lib/search-params";
import { BUTTON_PRIMARY, FILTER_FIELD, PageHeading } from "@/app/components/ui";
import { readingTimeLabel } from "@/lib/reading-time";
import { liveTagsForUser, tagFilterOptions } from "@/lib/tag-queries";
import { TAG_PARAM } from "@/lib/tag-filter";
import {
  TagFilterFields,
  TagFilterRow,
} from "@/app/components/tag-filter-row";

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
  const q = stringParam(sp, "q").trim();
  const source = stringParam(sp, "source");
  const author = stringParam(sp, "author");
  const tagIds = stringArrayParam(sp, TAG_PARAM);

  const [items, authors, tags] = await Promise.all([
    prisma.item.findMany({
      where: {
        AND: [
          { userId },
          q ? { title: { contains: q, mode: "insensitive" } } : {},
          source ? { source: source as SourceType } : {},
          author ? { authors: { some: { name: author } } } : {},
          tagIds.length > 0 ? { tags: { some: { id: { in: tagIds } } } } : {},
        ],
      },
      include: {
        authors: true,
        tags: { orderBy: { name: "asc" } },
        _count: { select: { highlights: true } },
      },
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

  const hasFilters = q || source || author || tagIds.length > 0;

  return (
    <div className="space-y-8">
      <div className="space-y-3 border-b border-border pb-6 text-sm">
        <form
          method="get"
          className="flex flex-wrap items-center gap-3"
        >
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search titles…"
            className={`min-w-[10rem] ${FILTER_FIELD}`}
          />
          <select
            name="source"
            defaultValue={source}
            className={`min-w-[8rem] ${FILTER_FIELD}`}
          >
            <option value="">All sources</option>
            {SOURCE_VALUES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            name="author"
            defaultValue={author}
            className={`min-w-[8rem] ${FILTER_FIELD}`}
          >
            <option value="">All authors</option>
            {authors.map((a) => (
              <option key={a.id} value={a.name}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className={`px-3 py-1.5 ${BUTTON_PRIMARY}`}
          >
            Filter
          </button>
          {hasFilters && (
            <Link href="/" className="text-muted underline underline-offset-2">
              Clear
            </Link>
          )}
          <TagFilterFields selectedIds={tagIds} />
        </form>

        {tagFilter.options.length > 0 && (
          <TagFilterRow
            tags={tagFilter.options}
            selectedIds={tagIds}
            params={sp}
          />
        )}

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
        <ul className="divide-y divide-border">
          {items.map((item) => {
            const timeLabel = readingTimeLabel({
              wordCount: item.wordCount,
              progress: item.progress,
            });
            return (
              <li key={item.id} className="py-5">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={`/items/${item.id}`}
                    className="group block min-w-0 flex-1"
                  >
                    <h2 className="font-reading text-lg group-hover:underline">
                      {item.title}
                    </h2>
                    {item.progress > 0 && item.progress < 100 && (
                      <div className="mt-2 h-1 w-full bg-border">
                        <div
                          className="h-full bg-foreground"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}
                    <p className="mt-1 text-sm text-muted">
                      {item.authors.length > 0
                        ? item.authors.map((a) => a.name).join(", ") + " · "
                        : ""}
                      {SOURCE_LABELS[item.source]}
                      {" · "}
                      {item._count.highlights}{" "}
                      {item._count.highlights === 1
                        ? "highlight"
                        : "highlights"}
                      {timeLabel && ` · ${timeLabel}`}
                    </p>
                    {/* Shown on every row, filtered or not: a tag is only
                        ever noticed to be wrong or missing while scanning
                        the list, which is the one moment anyone would fix
                        it. Alphabetical here rather than by recency — this
                        is a fixed label on one item, not a list to pick
                        from. */}
                    {item.tags.length > 0 && (
                      <p className="mt-2 flex flex-wrap gap-1.5">
                        {item.tags.map((tag) => (
                          <span
                            key={tag.id}
                            className="border border-border px-1.5 py-0.5 text-xs text-muted"
                          >
                            {tag.name}
                          </span>
                        ))}
                      </p>
                    )}
                  </Link>
                  <div className="flex shrink-0 items-center gap-2">
                    <DownloadedBadge itemId={item.id} />
                    {item.progress >= 100 ? (
                      <span className="border border-success bg-success-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-success">
                        ✓ Completed
                      </span>
                    ) : item.progress > 0 ? (
                      <span className="text-xs whitespace-nowrap text-muted">
                        {item.progress}% read
                      </span>
                    ) : null}
                    <ItemActionsMenu
                      itemId={item.id}
                      title={item.title}
                      progress={item.progress}
                      tags={tags}
                      itemTags={item.tags}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
