"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import type { SourceType } from "@prisma/client";
import type { Formatting } from "@/lib/formatting";
import { MAX_PDF_BYTES, PDF_TOO_LARGE_MESSAGE } from "@/lib/limits";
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

type Method = "url" | "pdf" | "text";

// Every item has an author. When one genuinely can't be established — an
// unsigned post, a PDF carrying no metadata — it is recorded under this name
// rather than left blank, so nothing downstream has to tell "no author" and
// "author not known" apart.
const UNKNOWN_AUTHOR = "Unknown";

function parseAuthorNames(input: string): string[] {
  return [...new Set(input.split(",").map((a) => a.trim()).filter(Boolean))];
}

const SOURCE_OPTIONS: { value: SourceType; label: string }[] = [
  { value: "ARTICLE", label: "Article / blog" },
  { value: "SUBSTACK", label: "Substack" },
  { value: "X", label: "X (Twitter)" },
  { value: "BOOK", label: "Book" },
  { value: "PDF", label: "PDF" },
  { value: "OTHER", label: "Other" },
];

function guessSource(method: Method, url: string): SourceType {
  if (method === "pdf") return "PDF";
  if (method === "url") {
    const lower = url.toLowerCase();
    if (lower.includes("substack.com")) return "SUBSTACK";
    if (lower.includes("x.com") || lower.includes("twitter.com")) return "X";
  }
  return "ARTICLE";
}

type PdfUpload = { storagePath: string; pageCount: number; hasText: boolean };

export function AddForm() {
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
        source: guessSource(method, url),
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

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-reading">Check the details</h1>
          <p className="mt-1 text-sm text-muted">
            {review.pdf
              ? `${review.pdf.pageCount} page${review.pdf.pageCount === 1 ? "" : "s"} — the PDF will be shown in its original layout.`
              : `${review.content.length.toLocaleString()} characters extracted — the body text is saved exactly as it came out.`}
          </p>
        </div>

        {review.pdf && !review.pdf.hasText && (
          <p className="border border-border-strong bg-black/[.02] px-3 py-2 text-sm text-muted">
            This PDF has no selectable text layer — it&rsquo;s most likely a scan.
            It will still be readable, but text can&rsquo;t be selected or
            highlighted.
          </p>
        )}

        <div className="space-y-4">
          <label className="block">
            <span className="text-sm text-muted">Title</span>
            <input
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
              value={review.title}
              onChange={(e) => setReview({ ...review, title: e.target.value })}
            />
          </label>

          <div>
            <label className="block">
              <span
                className={`text-sm ${authorMissing ? "text-danger" : "text-muted"}`}
              >
                Author(s) — separate multiple with commas
              </span>
              <input
                ref={authorInputRef}
                className={`mt-1 w-full border bg-transparent px-3 py-2 focus:outline-none focus:border-foreground ${
                  authorMissing
                    ? "border-danger bg-danger-bg"
                    : "border-border-strong"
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
            <span className="text-sm text-muted">Source</span>
            <select
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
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

        </div>

        {error && <p className="text-sm text-red-700">{error}</p>}

        <div className="flex gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="border border-foreground bg-foreground px-4 py-2 text-sm text-background disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save & start reading"}
          </button>
          <button
            onClick={handleBackFromReview}
            className="border border-border-strong px-4 py-2 text-sm"
          >
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-reading">Add something to read</h1>
        <p className="mt-1 text-sm text-muted">
          Bring in a URL, a PDF, or plain text. Reading and highlighting
          happen here in the app.
        </p>
      </div>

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
          className="w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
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
          className="w-full border border-border-strong bg-transparent px-3 py-2 text-sm"
        />
      )}

      {method === "text" && (
        <div className="space-y-3">
          <input
            value={textTitle}
            onChange={(e) => setTextTitle(e.target.value)}
            placeholder="Title for this piece"
            className="w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the text you want to read and highlight…"
            rows={10}
            className="w-full border border-border-strong bg-transparent px-3 py-2 font-reading focus:outline-none focus:border-foreground"
          />
        </div>
      )}

      {error && <p className="text-sm text-red-700">{error}</p>}

      <button
        onClick={handleExtract}
        disabled={status !== null}
        className="border border-foreground bg-foreground px-4 py-2 text-sm text-background disabled:opacity-50"
      >
        {status ?? "Continue"}
      </button>
    </div>
  );
}
