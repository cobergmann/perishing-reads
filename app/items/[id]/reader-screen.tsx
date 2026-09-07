"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { notFound } from "next/navigation";
import { renderParagraphs } from "@/lib/highlight-render";
import type { Formatting } from "@/lib/formatting";
import type { SourceType } from "@prisma/client";
import { SOURCE_LABELS } from "@/lib/sources";
import { readingTimeLabel, UNKNOWN_READING_SPEED } from "@/lib/reading-speed";
import type { ReadingSpeed } from "@/lib/reading-speed";
import { currentAccountId } from "@/lib/supabase/client";
import { readItem, readReadingSpeed, saveItem, saveReadingSpeed } from "@/lib/local/store";
import type { LocalHighlight, LocalItem } from "@/lib/local/db";
import { getReaderPayload } from "./reader-payload";
import { Reader } from "./reader";
import { PdfLoader } from "./pdf-loader";
import { ProgressTracker } from "./progress-tracker";
import ReaderSkeleton from "./loading";

// The reader, rendering from this device's own copy first and the server's
// second.
//
// The page above this holds nothing belonging to an account, which is what
// lets a service worker cache it (see lib/sw.ts). Everything a reader would
// recognise as theirs — the article, its highlights, how far in they are —
// arrives here instead: out of the local store immediately, then out of a
// server payload when one comes back.
//
// Both paths end in the same renderParagraphs call. That matters more than it
// looks: highlights are anchored by character offsets into the item's text,
// so two renderers that disagreed by one character would paint highlights
// over the wrong words, and would do it convincingly.

type Loaded = {
  item: LocalItem;
  highlights: LocalHighlight[];
  speed: ReadingSpeed;
};

export function ReaderScreen({ itemId }: { itemId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Three ways to have nothing on screen, and they are not the same thing.
  // "gone" is the server saying this item is not yours; "unreachable" is not
  // having been able to ask. The first is a not-found page, the second is a
  // reason to wait — and, once items can be downloaded, to go on showing what
  // is stored.
  const [gone, setGone] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const accountRef = useRef<string | null>(null);

  // Fetches the server's copy and keeps it. Also the refresh after a write:
  // the highlight the reader just made is on the server, and this is what
  // brings it back into the local copy the screen is rendering from.
  const sync = useCallback(async () => {
    const userId = accountRef.current;
    if (!userId) return;
    try {
      const payload = await getReaderPayload(itemId);
      if (!payload) {
        setGone(true);
        return;
      }
      await saveItem(userId, payload.item, payload.highlights);
      await saveReadingSpeed(userId, payload.speed);
      setLoaded({
        item: payload.item,
        highlights: payload.highlights,
        speed: payload.speed,
      });
      setUnreachable(false);
    } catch {
      // Could not ask. If a stored copy is already on screen it stays there,
      // which is the whole point of having one.
      setUnreachable(true);
    }
  }, [itemId]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const userId = await currentAccountId();
      if (cancelled) return;
      accountRef.current = userId;
      if (!userId) {
        // Nobody is signed in on this device. The proxy sends such a request
        // to /login before it ever reaches here, so this is the rare case of
        // a session ending while the page was open.
        setGone(true);
        return;
      }

      // The stored copy paints first when there is one. An article opened
      // before is on screen in a frame, rather than after a round trip.
      const stored = await readItem(userId, itemId);
      if (cancelled) return;
      if (stored) {
        const speed = await readReadingSpeed(userId);
        if (cancelled) return;
        setLoaded({ item: stored.item, highlights: stored.highlights, speed });
      }

      await sync();
    })();

    return () => {
      cancelled = true;
    };
    // Deliberately keyed on the item alone: sync is stable for one item, and
    // re-running this on anything else would refetch mid-read.
  }, [itemId, sync]);

  if (gone) notFound();

  if (!loaded) {
    if (unreachable) {
      return (
        <p className="py-16 text-center text-sm text-muted">
          This one isn&rsquo;t stored on this device, and there&rsquo;s no
          connection to fetch it with.
        </p>
      );
    }
    return <ReaderSkeleton />;
  }

  const { item, highlights, speed } = loaded;

  // Null unless the reader's own history is settled enough to stand behind a
  // number — see lib/reading-speed.ts. Nothing is shown in its place: an
  // estimate hedged into meaninglessness is worse than an honest silence.
  const timeLabel = readingTimeLabel({
    wordCount: item.wordCount,
    progress: item.progress,
    speed: speed ?? UNKNOWN_READING_SPEED,
  });

  // An item backed by a stored file is shown as the original document rather
  // than as reflowed text. Its presence — not `source` — is what decides,
  // since a reader can set source to PDF on anything.
  const isPdf = Boolean(item.storagePath);

  const highlightsById = Object.fromEntries(
    highlights.map((h) => [h.id, { text: h.text, note: h.note }]),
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
          <p className="mt-2 text-sm text-muted">{item.authors.join(", ")}</p>
        )}
        <p className="mt-2 text-xs tracking-wide text-muted uppercase">
          {SOURCE_LABELS[item.source as SourceType]}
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

      {isPdf ? (
        <PdfLoader
          itemId={item.id}
          contentLength={item.content.length}
          highlightsById={highlightsById}
          highlights={highlights.map((h) => ({
            id: h.id,
            startOffset: h.startOffset,
            endOffset: h.endOffset,
          }))}
          onChanged={sync}
        />
      ) : (
        <Reader itemId={item.id} highlightsById={highlightsById} onChanged={sync}>
          {renderParagraphs(
            item.content,
            highlights,
            item.formatting as Formatting | null,
          )}
        </Reader>
      )}
    </article>
  );
}
