import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { SkeletonBlock, SkeletonRows } from "@/app/components/skeleton";
import { requireUserId } from "@/lib/supabase/dal";
import { stringArrayParam, stringParam } from "@/lib/search-params";
import { BUTTON_PRIMARY, FILTER_FIELD, PageHeading } from "@/app/components/ui";
import { HighlightCard } from "./highlight-card";
import { tagFilterOptions, tagsWithHighlightsForUser } from "@/lib/tag-queries";
import { TAG_PARAM } from "@/lib/tag-filter";
import {
  TagFilterFields,
  TagFilterRow,
} from "@/app/components/tag-filter-row";

// Paged by article, not by highlight, so a piece is never split across the
// boundary. MAX_ARTICLES caps what a hand-edited ?articles= can ask for.
const ARTICLES_PER_PAGE = 10;
const MAX_ARTICLES = 200;

// Same shape as the library page: the heading is static and paints with the
// shell, the filter form and results wait on the database behind a boundary.
export default function HighlightsPage(props: PageProps<"/highlights">) {
  return (
    <div className="space-y-8">
      <PageHeading title="All Highlights">
        Everything you&rsquo;ve highlighted, across everything you&rsquo;ve read.
      </PageHeading>

      <Suspense fallback={<HighlightsSkeleton />}>
        <HighlightsContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

function HighlightsSkeleton() {
  return (
    <div className="space-y-8">
      <div className="animate-pulse border-b border-border pb-6">
        <SkeletonBlock className="h-9 w-full" />
      </div>
      <SkeletonRows rows={4} />
    </div>
  );
}

async function HighlightsContent({
  searchParams,
}: {
  searchParams: PageProps<"/highlights">["searchParams"];
}) {
  const userId = await requireUserId();
  const sp = await searchParams;
  const itemFilter = stringParam(sp, "item");
  const tagIds = stringArrayParam(sp, TAG_PARAM);
  const shown = parseShown(sp.articles);

  // One row per article, not per highlight, so it's small enough to fetch
  // whole — and it has to be whole, since it fills the filter dropdown.
  //
  // The tag row is fetched separately rather than derived from these, since
  // these are already narrowed by whatever tags are picked and the row has to
  // go on offering the ones that could be added.
  const [articles, tags] = await Promise.all([
    prisma.item.findMany({
      where: {
        userId,
        highlights: { some: {} },
        // Any one of them, matching the library: two tags picked widens the
        // register rather than narrowing it.
        ...(tagIds.length > 0
          ? { tags: { some: { id: { in: tagIds } } } }
          : {}),
      },
      select: {
        id: true,
        title: true,
        _count: { select: { highlights: true } },
        highlights: {
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
    tagsWithHighlightsForUser(userId),
  ]);

  // Same as the library: a tag archived since the filter was set still has
  // to be visible, and one deleted since has to be accounted for.
  const tagFilter = await tagFilterOptions(userId, tagIds, tags);

  const totalHighlights = articles.reduce(
    (sum, a) => sum + a._count.highlights,
    0,
  );

  // Most recently highlighted first. Sorted here rather than in the query
  // because the key is max(highlight.createdAt), which Prisma won't order by.
  const byRecency = [...articles].sort(
    (a, b) =>
      b.highlights[0].createdAt.getTime() - a.highlights[0].createdAt.getTime(),
  );

  // The dropdown is read down for a name, so it goes alphabetical instead.
  const byTitle = [...articles].sort((a, b) => a.title.localeCompare(b.title));

  const selected = itemFilter
    ? (articles.find((a) => a.id === itemFilter) ?? null)
    : null;
  const visible = itemFilter
    ? selected
      ? [selected]
      : []
    : byRecency.slice(0, shown);

  // Safe to query by id alone: these came out of a query already scoped to
  // this user's items. Ordered by offset — reading order, not capture order.
  const highlights = visible.length
    ? await prisma.highlight.findMany({
        where: { itemId: { in: visible.map((a) => a.id) } },
        orderBy: [{ itemId: "asc" }, { startOffset: "asc" }],
      })
    : [];

  const byArticle = new Map<string, typeof highlights>();
  for (const h of highlights) {
    const group = byArticle.get(h.itemId);
    if (group) group.push(h);
    else byArticle.set(h.itemId, [h]);
  }

  const hasMore = !itemFilter && byRecency.length > visible.length;

  // "Load more" has to carry the tag filter, or the eleventh article onwards
  // would arrive unfiltered.
  const moreParams = new URLSearchParams();
  for (const id of tagIds) moreParams.append(TAG_PARAM, id);
  moreParams.set(
    "articles",
    String(Math.min(shown + ARTICLES_PER_PAGE, MAX_ARTICLES)),
  );

  // Only when there is genuinely nothing, rather than nothing *matching*:
  // a filter that emptied the page still has to render its own controls, or
  // the only way back is the browser's own button.
  if (articles.length === 0 && tagIds.length === 0) {
    return (
      <p className="text-sm text-muted">
        No highlights yet — they show up here as you{" "}
        <Link href="/" className="underline underline-offset-2">
          read what&rsquo;s in your library
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3 border-b border-border pb-6">
        <p className="text-xs tracking-wide text-muted uppercase">
          {totalHighlights} {totalHighlights === 1 ? "highlight" : "highlights"}{" "}
          across {articles.length}{" "}
          {articles.length === 1 ? "article" : "articles"}
        </p>
        <form method="get" className="flex flex-wrap items-center gap-3 text-sm">
          <select
            name="item"
            defaultValue={itemFilter}
            aria-label="Filter by article"
            className={`min-w-[12rem] ${FILTER_FIELD}`}
          >
            <option value="">All articles</option>
            {byTitle.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a._count.highlights})
              </option>
            ))}
          </select>
          <button
            type="submit"
            className={`px-3 py-1.5 ${BUTTON_PRIMARY}`}
          >
            Filter
          </button>
          {(itemFilter || tagIds.length > 0) && (
            <Link
              href="/highlights"
              className="text-muted underline underline-offset-2"
            >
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
            pathname="/highlights"
          />
        )}
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-muted">
          {tagIds.length > 0
            ? "Nothing you’ve highlighted carries those tags — "
            : "That article has no highlights any more — "}
          <Link href="/highlights" className="underline underline-offset-2">
            show all of them
          </Link>
          .
        </p>
      ) : (
        <div className="space-y-12">
          {visible.map((article) => (
            <section key={article.id} className="space-y-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-reading text-lg">
                  <Link
                    href={`/items/${article.id}`}
                    className="underline underline-offset-2 decoration-border-strong hover:decoration-foreground"
                  >
                    {article.title}
                  </Link>
                </h2>
                <span className="shrink-0 text-xs tracking-wide text-muted uppercase">
                  {article._count.highlights}{" "}
                  {article._count.highlights === 1 ? "highlight" : "highlights"}
                </span>
              </div>
              <ul className="space-y-8">
                {(byArticle.get(article.id) ?? []).map((h) => (
                  <HighlightCard
                    key={h.id}
                    highlightId={h.id}
                    itemId={article.id}
                    itemTitle={article.title}
                    text={h.text}
                    note={h.note}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {hasMore && (
        // scroll={false}: the new articles appear below where you're stood.
        <Link
          href={`/highlights?${moreParams.toString()}`}
          scroll={false}
          className="block border border-border-strong px-3 py-2 text-center text-sm hover:border-foreground"
        >
          Load more articles
        </Link>
      )}
    </div>
  );
}

function parseShown(raw: string | string[] | undefined) {
  const n = Math.trunc(Number(typeof raw === "string" ? raw : ""));
  if (!Number.isFinite(n)) return ARTICLES_PER_PAGE;
  return Math.min(Math.max(n, ARTICLES_PER_PAGE), MAX_ARTICLES);
}
