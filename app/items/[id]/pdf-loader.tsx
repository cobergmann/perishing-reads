"use client";

import { useEffect, useState } from "react";
import { SkeletonBlock } from "@/app/components/skeleton";
import type { HighlightInfo } from "./use-highlight-popover";
import type { PdfHighlight } from "./pdf-reader";
import { getPdfUrl } from "./reader-payload";
import { PdfReader } from "./pdf-reader";

// The one part of the reader that still needs a network every time.
//
// pdf.js fetches the file itself, so it needs a URL it can request directly,
// and that URL is signed and expires within the hour. It therefore cannot
// travel with the payload the local store keeps, and cannot be stored
// alongside it: what it grants access to would outlive what it is allowed to
// grant. So it is fetched here, on its own, when a PDF is actually opened.
//
// This is also why PDFs are not available offline. Article text is the item;
// a PDF's text is a description of a file the reader still has to fetch.

type PdfLoaderProps = {
  itemId: string;
  userId: string;
  contentLength: number;
  highlightsById: Record<string, HighlightInfo>;
  highlights: PdfHighlight[];
  onChanged: () => void;
};

// The result carries the item it belongs to, so switching items resets the
// view without an effect having to clear the previous one first.
type Fetched = { itemId: string; url: string | null };

export function PdfLoader({ itemId, ...rest }: PdfLoaderProps) {
  const [fetched, setFetched] = useState<Fetched | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPdfUrl(itemId)
      .then((url) => {
        if (!cancelled) setFetched({ itemId, url });
      })
      .catch(() => {
        if (!cancelled) setFetched({ itemId, url: null });
      });
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  const current = fetched?.itemId === itemId ? fetched : null;

  if (!current) {
    return (
      <div className="animate-pulse space-y-4" aria-hidden>
        <SkeletonBlock className="h-96 w-full" />
      </div>
    );
  }

  if (current.url === null) {
    return (
      <p className="text-sm text-muted">
        This PDF needs a connection to open. Its highlights are here, but the
        document itself isn&rsquo;t stored on this device.
      </p>
    );
  }

  return <PdfReader itemId={itemId} fileUrl={current.url} {...rest} />;
}
