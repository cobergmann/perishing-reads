import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { SkeletonBlock, SkeletonRows } from "@/app/components/skeleton";
import { requireUserId } from "@/lib/supabase/dal";
import { HighlightCard } from "./highlight-card";

// How many articles' worth of highlights a page shows before "Load more".
// The unit is articles rather than highlights so a piece is never split
// across the boundary — a group that stops mid-way and resumes below a
// button reads as two different articles with the same name.
const ARTICLES_PER_PAGE = 10;

// A ceiling on what a hand-edited ?articles= can ask the database for. Load
// more walks up to it a page at a time; past it the answer is the article
// filter, not a longer page.
const MAX_ARTICLES = 200;

// Same shape as the library page: the heading is static and paints with the
// shell, the filter form and results wait on the database behind a boundary.
export default function HighlightsPage(props: PageProps<"/highlights">) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-reading">All Highlights</h1>
        <p className="mt-1 text-sm text-muted">
          Everything you&rsquo;ve highlighted, across everything you&rsquo;ve read.
        </p>
      </div>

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
  const itemFilter = typeof sp.item === "string" ? sp.item : "";
  const shown = parseShown(sp.articles);

  // Every article the reader has highlighted, with its highlight count and
  // the timestamp of its most recent one. It's one row per article, not per
  // highlight, so it stays small enough to fetch whole — and it has to be
  // whole, because it fills the filter dropdown, which can't offer a
  // shortened list of articles without hiding the one being looked for.
  const articles = await prisma.item.findMany({
    where: { userId, highlights: { some: {} } },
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
  });

  const totalHighlights = articles.reduce(
    (sum, a) => sum + a._count.highlights,
    0,
  );

  // Most recently highlighted article first — the piece you were reading
  // last is the one you're most likely to have come here for. Sorted here
  // rather than in the query because the key is max(highlight.createdAt),
  // which Prisma won't order a relation by.
  const byRecency = [...articles].sort(
    (a, b) =>
      b.highlights[0].createdAt.getTime() - a.highlights[0].createdAt.getTime(),
  );

  // The dropdown is sorted by title instead: you pick from it by reading
  // down it for a name, and alphabetical is what makes that scannable.
  const byTitle = [...articles].sort((a, b) => a.title.localeCompare(b.title));

  const selected = itemFilter
    ? (articles.find((a) => a.id === itemFilter) ?? null)
    : null;
  const visible = itemFilter
    ? selected
      ? [selected]
      : []
    : byRecency.slice(0, shown);

  // Safe to query by id alone: these ids came out of a query already scoped
  // to this user's items.
  const highlights = visible.length
    ? await prisma.highlight.findMany({
        where: { itemId: { in: visible.map((a) => a.id) } },
        // Reading order, not capture order. A passage highlighted on a
        // second pass through an article belongs where it sits in the text,
        // not at the top of the piece above the opening line.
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

  if (articles.length === 0) {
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
            className="flex-1 min-w-[12rem] border border-border-strong bg-transparent px-3 py-1.5 focus:outline-none focus:border-foreground"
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
            className="border border-foreground bg-foreground px-3 py-1.5 text-background"
          >
            Filter
          </button>
          {itemFilter && (
            <Link
              href="/highlights"
              className="text-muted underline underline-offset-2"
            >
              Clear
            </Link>
          )}
        </form>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-muted">
          That article has no highlights any more —{" "}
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
        // scroll={false} so the page doesn't jump back to the heading the
        // moment the articles you asked for appear below where you're stood.
        <Link
          href={`/highlights?articles=${Math.min(shown + ARTICLES_PER_PAGE, MAX_ARTICLES)}`}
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
  const parsed = Number(typeof raw === "string" ? raw : "");
  if (!Number.isFinite(parsed)) return ARTICLES_PER_PAGE;
  return Math.min(Math.max(Math.trunc(parsed), ARTICLES_PER_PAGE), MAX_ARTICLES);
}
