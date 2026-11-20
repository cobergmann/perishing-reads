"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import type { SourceType } from "@prisma/client";
import type { Formatting } from "@/lib/formatting";
import { MAX_PDF_BYTES, PDF_TOO_LARGE_MESSAGE } from "@/lib/limits";
import { SOURCE_OPTIONS } from "@/lib/sources";
import {
  Banner,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  FIELD,
  LABEL,
  PageHeading,
} from "@/app/components/ui";
import {
  createPdfUpload,
  discardPdfUpload,
  extractContent,
  saveItem,
  type ExtractInput,
} from "./actions";
import {
  extractPdfMetadata,
  extractPdfText,
  openPdfFromData,
} from "@/lib/pdf-client";
import { TagPicker } from "@/app/components/tag-picker";
import {
  commitDraftTag,
  EMPTY_TAG_SELECTION,
  type TagOption,
  type TagSelection,
} from "@/lib/tags";

type Method = "url" | "pdf" | "text";

// Every item has an author. When one genuinely can't be established — an
// unsigned post, a PDF carrying no metadata — it is recorded under this name
// rather than left blank, so nothing downstream has to tell "no author" and
// "author not known" apart.
const UNKNOWN_AUTHOR = "Unknown";

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function parseAuthorNames(input: string): string[] {
  return [...new Set(input.split(",").map((a) => a.trim()).filter(Boolean))];
}

// A first guess at what kind of thing this is, corrected on the review
// screen. It no longer reads the host: the categories are about the form of
// a document and a URL does not say whether what is at the end of it is an
// article, an essay or a transcript. Article is the answer that is right
// most of the time and cheapest to correct when it isn't.
function guessSource(method: Method): SourceType {
  return method === "pdf" ? "PDF" : "ARTICLE";
}

type PdfUpload = { storagePath: string; pageCount: number; hasText: boolean };

export function AddForm({ tags }: { tags: TagOption[] }) {
  const [method, setMethod] = useState<Method>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [textTitle, setTextTitle] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const authorInputRef = useRef<HTMLInputElement>(null);

  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Which step of "Continue" is running, or null when idle. A PDF goes
  // through several (parse, then upload — the latter slow on a 25MB file),
  // so the label says which rather than just that something is happening.
  const [status, setStatus] = useState<string | null>(null);

  const [review, setReview] = useState<{
    title: string;
    authors: string;
    source: SourceType;
    sourceUrl: string | null;
    content: string;
    formatting?: Formatting;
    pdf?: PdfUpload;
  } | null>(null);

  // Kept outside `review` because that object is rebuilt wholesale by each
  // extraction, and tags chosen for a piece should survive going Back to fix
  // the URL and coming forward again. The half-typed name in the picker's
  // field is kept here as well, for both that reason and because saving has
  // to be able to reach it.
  const [tagSelection, setTagSelection] =
    useState<TagSelection>(EMPTY_TAG_SELECTION);
  const [tagDraft, setTagDraft] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);

  // A PDF never reaches a Server Action as bytes. It's parsed here in the
  // browser (pdf.js is the only thing that can render it anyway, and having
  // the *same* extractor produce the stored text is what will let highlight
  // offsets line up with the rendered page later), then uploaded straight to
  // Supabase Storage with a one-shot signed URL.
  async function handlePdf() {
    if (!pdfFile) {
      setError("Choose a PDF file first.");
      return;
    }
    if (pdfFile.size > MAX_PDF_BYTES) {
      setError(PDF_TOO_LARGE_MESSAGE);
      return;
    }

    const file = pdfFile;
    setError(null);

    try {
      setStatus("Reading PDF…");
      const bytes = await file.arrayBuffer();

      let doc;
      try {
        doc = await openPdfFromData(bytes);
      } catch {
        throw new Error(
          "This file couldn't be opened as a PDF — it may be corrupt or password-protected.",
        );
      }

      const meta = await extractPdfMetadata(doc);
      const text = await extractPdfText(doc);
      const pageCount = doc.numPages;
      await doc.destroy();

      setStatus("Uploading…");
      const { path, signedUrl } = await createPdfUpload({
        fileName: file.name,
        size: file.size,
      });

      const upload = await fetch(signedUrl, {
        method: "PUT",
        body: file,
        headers: { "content-type": "application/pdf" },
      });
      if (!upload.ok) {
        throw new Error(`Upload failed (${upload.status}).`);
      }

      const fallbackTitle = file.name.replace(/\.pdf$/i, "") || "Untitled";
      setReview({
        title: meta.title || fallbackTitle,
        authors: meta.author ?? "",
        source: "PDF",
        sourceUrl: null,
        content: text,
        pdf: { storagePath: path, pageCount, hasText: text.trim().length > 0 },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add this PDF.");
    } finally {
      setStatus(null);
    }
  }

  async function handleExtract() {
    setError(null);
    if (method === "pdf") {
      await handlePdf();
      return;
    }

    const input: ExtractInput =
      method === "url"
        ? { method: "url", url }
        : { method: "text", text, title: textTitle };

    setStatus("Extracting…");
    try {
      const result = await extractContent(input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setReview({
        title: result.result.title,
        authors: result.result.byline?.replace(/^by\s+/i, "") ?? "",
        source: guessSource(method),
        sourceUrl: method === "url" ? url : null,
        content: result.result.content,
        formatting: result.result.formatting,
      });
    } finally {
      setStatus(null);
    }
  }

  function handleSave() {
    if (!review) return;
    const authorNames = parseAuthorNames(review.authors);
    if (authorNames.length === 0) {
      // The field is already marked and carries its own message, so put the
      // cursor in it rather than repeating that message further down.
      authorInputRef.current?.focus();
      return;
    }

    // A name left in the tag field counts as a tag. It is sitting on screen
    // next to a button that says "Save & start reading", so saving without
    // it would be the app discarding something the reader can see they
    // typed. Pressing Add is a convenience, not the commitment.
    const committed = commitDraftTag(tags, tagSelection, tagDraft);
    if (!committed.ok) {
      // Whatever is wrong with that name has to be fixed before the item can
      // be saved, rather than the tag being dropped to let the save through.
      setTagError(committed.error);
      return;
    }
    const tagging = committed.selection;
    setTagSelection(tagging);
    setTagDraft("");
    setTagError(null);

    setError(null);
    startSaving(async () => {
      try {
        await saveItem({
          title: review.title,
          authorNames,
          source: review.source,
          sourceUrl: review.sourceUrl,
          content: review.content,
          formatting: review.formatting,
          storagePath: review.pdf?.storagePath ?? null,
          pageCount: review.pdf?.pageCount ?? null,
          tagIds: tagging.tagIds,
          newTagNames: tagging.newTagNames,
        });
      } catch (e) {
        unstable_rethrow(e);
        setError(e instanceof Error ? e.message : "Failed to save.");
      }
    });
  }

  // Leaving the review screen for a PDF means the file is already sitting in
  // the bucket with nothing pointing at it — drop it rather than leak it.
  function handleBackFromReview() {
    const storagePath = review?.pdf?.storagePath;
    setReview(null);
    if (storagePath) {
      void discardPdfUpload({ storagePath }).catch(() => {
        // A leftover object is not worth blocking the user over.
      });
    }
  }

  if (review) {
    // Nothing was recognised, so the field is asking the user for something
    // rather than showing them a result — say so, and make it look different
    // from the fields that came back filled in.
    const authorMissing = parseAuthorNames(review.authors).length === 0;
    const authorUnknown = review.authors.trim() === UNKNOWN_AUTHOR;

    // A PDF is measured in pages, since it keeps its own layout; anything
    // else is measured in the characters that came out of the extraction.
    const summary = review.pdf
      ? `${plural(review.pdf.pageCount, "page")} — the PDF will be shown in its original layout.`
      : `${review.content.length.toLocaleString()} characters extracted — the body text is saved exactly as it came out.`;

    return (
      <div className="space-y-6">
        <PageHeading title="Check the details">{summary}</PageHeading>

        {review.pdf && !review.pdf.hasText && (
          <Banner tone="muted">
            This PDF has no selectable text layer — it&rsquo;s most likely a scan.
            It will still be readable, but text can&rsquo;t be selected or
            highlighted.
          </Banner>
        )}

        <div className="space-y-4">
          <label className="block">
            <span className={LABEL}>Title</span>
            <input
              className={`mt-1 ${FIELD}`}
              value={review.title}
              onChange={(e) => setReview({ ...review, title: e.target.value })}
            />
          </label>

          <div>
            <label className="block">
              <span className={authorMissing ? "block text-sm text-danger" : LABEL}>
                Author(s) — separate multiple with commas
              </span>
              <input
                ref={authorInputRef}
                className={`mt-1 ${FIELD} ${
                  authorMissing ? "border-danger bg-danger-bg" : ""
                }`}
                value={review.authors}
                onChange={(e) =>
                  setReview({ ...review, authors: e.target.value })
                }
                placeholder="e.g. Jane Doe, John Smith"
                aria-invalid={authorMissing}
              />
            </label>

            <label className="mt-2 flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={authorUnknown}
                onChange={(e) =>
                  setReview({
                    ...review,
                    authors: e.target.checked ? UNKNOWN_AUTHOR : "",
                  })
                }
              />
              I don&rsquo;t know who wrote this
            </label>

            {authorMissing && (
              <p className="mt-2 text-sm text-danger">
                No author was recognised — name one before saving, or tick the
                box above.
              </p>
            )}
          </div>

          <label className="block">
            <span className={LABEL}>Source</span>
            <select
              className={`mt-1 ${FIELD}`}
              value={review.source}
              onChange={(e) =>
                setReview({ ...review, source: e.target.value as SourceType })
              }
            >
              {SOURCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <TagPicker
            tags={tags}
            value={tagSelection}
            onChange={setTagSelection}
            draft={tagDraft}
            onDraftChange={setTagDraft}
            error={tagError}
            onError={setTagError}
            disabled={saving}
          />
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        <div className="flex gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className={`px-4 py-2 text-sm ${BUTTON_PRIMARY}`}
          >
            {saving ? "Saving…" : "Save & start reading"}
          </button>
          <button
            onClick={handleBackFromReview}
            className={`px-4 py-2 text-sm ${BUTTON_SECONDARY}`}
          >
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading title="Add something to read">
        Bring in a URL, a PDF, or plain text. Reading and highlighting happen
        here in the app.
      </PageHeading>

      <div className="flex flex-wrap gap-2 text-sm">
        {(
          [
            ["url", "URL"],
            ["pdf", "Upload PDF"],
            ["text", "Paste text"],
          ] as [Method, string][]
        ).map(([m, label]) => (
          <button
            key={m}
            onClick={() => {
              setMethod(m);
              setError(null);
            }}
            className={
              method === m
                ? "border border-foreground bg-foreground px-3 py-1.5 text-background"
                : "border border-border-strong px-3 py-1.5 hover:bg-black/[.03]"
            }
          >
            {label}
          </button>
        ))}
      </div>

      {method === "url" && (
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/an-article"
          className={FIELD}
        />
      )}

      {method === "pdf" && (
        <input
          type="file"
          accept="application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            setPdfFile(file);
            setError(file && file.size > MAX_PDF_BYTES ? PDF_TOO_LARGE_MESSAGE : null);
          }}
          className={`${FIELD} text-sm`}
        />
      )}

      {method === "text" && (
        <div className="space-y-3">
          <input
            value={textTitle}
            onChange={(e) => setTextTitle(e.target.value)}
            placeholder="Title for this piece"
            className={FIELD}
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the text you want to read and highlight…"
            rows={10}
            className={`${FIELD} font-reading`}
          />
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      <button
        onClick={handleExtract}
        disabled={status !== null}
        className={`px-4 py-2 text-sm ${BUTTON_PRIMARY}`}
      >
        {status ?? "Continue"}
      </button>
    </div>
  );
}
