import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { SourceType } from "@prisma/client";

const SOURCE_LABELS: Record<SourceType, string> = {
  SUBSTACK: "Substack",
  X: "X (Twitter)",
  ARTICLE: "Article",
  BOOK: "Book",
  PDF: "PDF",
  OTHER: "Other",
};

const SOURCE_VALUES = Object.keys(SOURCE_LABELS) as SourceType[];

export default async function LibraryPage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const source = typeof sp.source === "string" ? sp.source : "";
  const author = typeof sp.author === "string" ? sp.author : "";

  const [items, authors] = await Promise.all([
    prisma.item.findMany({
      where: {
        AND: [
          q ? { title: { contains: q, mode: "insensitive" } } : {},
          source ? { source: source as SourceType } : {},
          author ? { authors: { some: { name: author } } } : {},
        ],
      },
      include: { authors: true, _count: { select: { highlights: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.author.findMany({ orderBy: { name: "asc" } }),
  ]);

  const hasFilters = q || source || author;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Library</h1>
        <p className="mt-1 text-sm text-muted">
          Everything you&rsquo;ve brought in to read.
        </p>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-center gap-3 border-b border-border pb-6 text-sm"
      >
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Search titles…"
          className="flex-1 min-w-[10rem] border border-border-strong bg-transparent px-3 py-1.5 focus:outline-none focus:border-foreground"
        />
        <select
          name="source"
          defaultValue={source}
          className="border border-border-strong bg-transparent px-3 py-1.5 focus:outline-none focus:border-foreground"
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
          className="border border-border-strong bg-transparent px-3 py-1.5 focus:outline-none focus:border-foreground"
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
          className="border border-foreground bg-foreground px-3 py-1.5 text-background"
        >
          Filter
        </button>
        {hasFilters && (
          <Link href="/" className="text-muted underline underline-offset-2">
            Clear
          </Link>
        )}
      </form>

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
          {items.map((item) => (
            <li key={item.id} className="py-5">
              <Link href={`/items/${item.id}`} className="group block">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-reading text-lg group-hover:underline">
                    {item.title}
                  </h2>
                  {item.progress >= 100 ? (
                    <span className="shrink-0 border border-success bg-success-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-success">
                      ✓ Completed
                    </span>
                  ) : item.progress > 0 ? (
                    <span className="shrink-0 text-xs whitespace-nowrap text-muted">
                      {item.progress}% read
                    </span>
                  ) : null}
                </div>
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
                  {item._count.highlights === 1 ? "highlight" : "highlights"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
