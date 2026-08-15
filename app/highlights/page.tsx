import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/supabase/dal";

export default async function HighlightsPage(props: PageProps<"/highlights">) {
  const userId = await requireUserId();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const highlights = await prisma.highlight.findMany({
    where: {
      item: { userId },
      ...(q
        ? {
            OR: [
              { text: { contains: q, mode: "insensitive" } },
              { note: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { item: { select: { id: true, title: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-reading">All Highlights</h1>
        <p className="mt-1 text-sm text-muted">
          Everything you&rsquo;ve highlighted, across everything you&rsquo;ve read.
        </p>
      </div>

      <form
        method="get"
        className="flex items-center gap-3 border-b border-border pb-6"
      >
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Search highlights and notes…"
          className="flex-1 border border-border-strong bg-transparent px-3 py-1.5 text-sm focus:outline-none focus:border-foreground"
        />
        <button
          type="submit"
          className="border border-foreground bg-foreground px-3 py-1.5 text-sm text-background"
        >
          Search
        </button>
        {q && (
          <Link
            href="/highlights"
            className="text-sm text-muted underline underline-offset-2"
          >
            Clear
          </Link>
        )}
      </form>

      {highlights.length === 0 ? (
        <p className="text-sm text-muted">
          {q ? "Nothing matches that search." : "No highlights yet."}
        </p>
      ) : (
        <ul className="space-y-8">
          {highlights.map((h) => (
            <li key={h.id} className="border-b border-border pb-8">
              <blockquote className="font-reading text-lg leading-relaxed">
                &ldquo;{h.text}&rdquo;
              </blockquote>
              {h.note && (
                <p className="mt-3 text-sm text-muted italic">{h.note}</p>
              )}
              <p className="mt-3 text-xs tracking-wide text-muted uppercase">
                <Link
                  href={`/items/${h.item.id}#highlight-${h.id}`}
                  className="underline underline-offset-2"
                >
                  {h.item.title}
                </Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
