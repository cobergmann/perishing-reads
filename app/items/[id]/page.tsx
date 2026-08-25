import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { renderParagraphs } from "@/lib/highlight-render";
import type { Formatting } from "@/lib/formatting";
import { Reader } from "./reader";
import { PdfReader } from "./pdf-reader";
import { ProgressTracker } from "./progress-tracker";
import { requireUserId } from "@/lib/supabase/dal";
import { getReadingSpeed } from "@/lib/reading-stats";
import { readingTimeLabel } from "@/lib/reading-speed";
import { createPdfReadUrl } from "@/lib/storage";
import { SOURCE_LABELS } from "@/lib/sources";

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

  // Null unless the reader's own history is settled enough to stand behind
  // a number — see lib/reading-speed.ts. Nothing is shown in its place: an
  // estimate hedged into meaninglessness is worse than an honest silence.
  const speed = await getReadingSpeed(userId);
  const timeLabel = readingTimeLabel({
    wordCount: item.wordCount,
    progress: item.progress,
    speed,
  });

  // An item backed by a stored file is shown as the original document rather
  // than as reflowed text. The signed URL is minted per request (it expires),
  // so it can't be part of a cached render.
  const isPdf = Boolean(item.storagePath);
  const pdfUrl = item.storagePath ? await createPdfReadUrl(item.storagePath) : null;

  const paragraphs = isPdf
    ? null
    : renderParagraphs(
        item.content,
        item.highlights,
        item.formatting as Formatting | null,
      );
  const highlightsById = Object.fromEntries(
    item.highlights.map((h) => [h.id, { text: h.text, note: h.note }]),
  );

  return (
    <article className="pb-32">
      {/* Scroll-depth progress is meaningless while a PDF is still painting
          its pages in, so PDFs opt out of it for now. */}
      {!isPdf && (
        <ProgressTracker
          itemId={item.id}
          initialProgress={item.progress}
          wordCount={item.wordCount}
        />
      )}

      <header className="mb-10 border-b border-border pb-6">
        <h1 className="text-3xl font-reading">{item.title}</h1>
        {item.authors.length > 0 && (
          <p className="mt-2 text-sm text-muted">
            {item.authors.map((a) => a.name).join(", ")}
          </p>
        )}
        <p className="mt-2 text-xs tracking-wide text-muted uppercase">
          {SOURCE_LABELS[item.source]}
          {item.pageCount !== null && (
            <>{` · ${item.pageCount} page${item.pageCount === 1 ? "" : "s"}`}</>
          )}
          {timeLabel && <>{` · ${timeLabel}`}</>}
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

      {pdfUrl ? (
        <PdfReader
          itemId={item.id}
          fileUrl={pdfUrl}
          contentLength={item.content.length}
          highlightsById={highlightsById}
          highlights={item.highlights.map((h) => ({
            id: h.id,
            startOffset: h.startOffset,
            endOffset: h.endOffset,
          }))}
        />
      ) : (
        <Reader itemId={item.id} highlightsById={highlightsById}>
          {paragraphs}
        </Reader>
      )}
    </article>
  );
}
