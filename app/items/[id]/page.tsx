import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { renderParagraphs } from "@/lib/highlight-render";
import type { Formatting } from "@/lib/formatting";
import { Reader } from "./reader";
import { ProgressTracker } from "./progress-tracker";
import { requireUserId } from "@/lib/supabase/dal";

const SOURCE_LABELS: Record<string, string> = {
  SUBSTACK: "Substack",
  X: "X (Twitter)",
  ARTICLE: "Article",
  BOOK: "Book",
  PDF: "PDF",
  OTHER: "Other",
};

export default async function ItemPage(props: PageProps<"/items/[id]">) {
  const userId = await requireUserId();
  const { id } = await props.params;

  const item = await prisma.item.findFirst({
    where: { id, userId },
    include: {
      authors: true,
      highlights: { orderBy: { startOffset: "asc" } },
    },
  });

  if (!item) notFound();

  const paragraphs = renderParagraphs(
    item.content,
    item.highlights,
    item.formatting as Formatting | null,
  );
  const highlightsById = Object.fromEntries(
    item.highlights.map((h) => [h.id, { text: h.text, note: h.note }]),
  );

  return (
    <article className="pb-32">
      <ProgressTracker itemId={item.id} initialProgress={item.progress} />

      <header className="mb-10 border-b border-border pb-6">
        <h1 className="text-3xl font-reading">{item.title}</h1>
        {item.authors.length > 0 && (
          <p className="mt-2 text-sm text-muted">
            {item.authors.map((a) => a.name).join(", ")}
          </p>
        )}
        <p className="mt-2 text-xs tracking-wide text-muted uppercase">
          {SOURCE_LABELS[item.source] ?? item.source}
          {item.sourceUrl && (
            <>
              {" · "}
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                source
              </a>
            </>
          )}
        </p>
      </header>

      <Reader itemId={item.id} highlightsById={highlightsById}>
        {paragraphs}
      </Reader>
    </article>
  );
}
