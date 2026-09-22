"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  extractFromText,
  extractFromUrl,
  type IngestResult,
} from "@/lib/ingestion";
import type { Formatting } from "@/lib/formatting";
import type { SourceType } from "@prisma/client";
import { requireUserId } from "@/lib/supabase/dal";
import { countWords } from "@/lib/word-count";
import { MAX_PDF_BYTES, PDF_TOO_LARGE_MESSAGE } from "@/lib/limits";
import { createPdfUploadTarget, deletePdfObject, isOwnedPath } from "@/lib/storage";
import { resolveTagIds } from "@/lib/tag-write";

export type ExtractInput =
  | { method: "url"; url: string }
  | { method: "text"; text: string; title: string };

export async function extractContent(
  input: ExtractInput,
): Promise<{ ok: true; result: IngestResult } | { ok: false; error: string }> {
  try {
    let result: IngestResult;
    switch (input.method) {
      case "url":
        if (!input.url.trim()) throw new Error("Enter a URL first.");
        result = await extractFromUrl(input.url.trim());
        break;
      case "text":
        if (!input.text.trim()) throw new Error("Paste some text first.");
        result = extractFromText(input.text, input.title.trim() || "Untitled");
        break;
    }
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Extraction failed.",
    };
  }
}

// Step one of a PDF upload: the browser sends only the file's name and size,
// and gets back a one-shot signed URL to PUT the bytes at. The file itself
// never passes through a Server Action, which is what lifts the old 3MB cap
// (Vercel's request body limit) off PDF uploads.
export async function createPdfUpload(data: { fileName: string; size: number }) {
  const userId = await requireUserId();

  if (!Number.isFinite(data.size) || data.size <= 0) {
    throw new Error("That file looks empty.");
  }
  // The bucket enforces this too — this check just fails fast with a message
  // the user can act on, rather than after a long upload.
  if (data.size > MAX_PDF_BYTES) {
    throw new Error(PDF_TOO_LARGE_MESSAGE);
  }

  return createPdfUploadTarget(userId, data.fileName);
}

// If the user abandons the review step, the bytes are already in the bucket
// with no Item pointing at them — clean them up rather than leaking storage.
export async function discardPdfUpload(data: { storagePath: string }) {
  const userId = await requireUserId();
  if (!isOwnedPath(userId, data.storagePath)) throw new Error("Not your file.");
  await deletePdfObject(data.storagePath);
}

export async function saveItem(data: {
  title: string;
  authorNames: string[];
  source: SourceType;
  sourceUrl: string | null;
  content: string;
  formatting?: Formatting;
  storagePath?: string | null;
  pageCount?: number | null;
  tagIds?: string[];
  newTagNames?: string[];
}) {
  const userId = await requireUserId();
  const title = data.title.trim();
  const content = data.content.trim();
  if (!title) throw new Error("Title is required.");
  // A scanned PDF has no text layer to extract, but the file itself is the
  // content and reads perfectly well — only text-only items need text.
  if (!content && !data.storagePath) throw new Error("Content is empty.");

  // A storage path arrives from the client, so it has to be re-checked
  // against the caller rather than trusted — otherwise an item could be
  // pointed at another user's uploaded file.
  if (data.storagePath && !isOwnedPath(userId, data.storagePath)) {
    throw new Error("Not your file.");
  }

  // An item without an author is not worth storing: the library filters and
  // groups by author, and a blank one silently drops out of both. The form
  // offers "Unknown" for the genuinely unattributable, so there is always
  // something to send.
  const authorNames = [...new Set(data.authorNames.map((n) => n.trim()).filter(Boolean))];
  if (authorNames.length === 0) throw new Error("At least one author is required.");

  const tagIds = await resolveTagIds(userId, data.tagIds ?? [], data.newTagNames ?? []);

  const item = await prisma.item.create({
    data: {
      userId,
      title,
      source: data.source,
      sourceUrl: data.sourceUrl,
      content,
      wordCount: countWords(content),
      formatting: data.formatting ?? undefined,
      storagePath: data.storagePath ?? null,
      pageCount: data.pageCount ?? null,
      authors: {
        connectOrCreate: authorNames.map((name) => ({
          where: { name },
          create: { name },
        })),
      },
      tags: { connect: tagIds.map((id) => ({ id })) },
    },
  });

  revalidatePath("/");
  redirect(`/items/${item.id}`);
}
