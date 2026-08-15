"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  extractFromHtml,
  extractFromPdf,
  extractFromText,
  extractFromUrl,
  type IngestResult,
} from "@/lib/ingestion";
import type { Formatting } from "@/lib/formatting";
import type { SourceType } from "@prisma/client";
import { requireUserId } from "@/lib/supabase/dal";
import { MAX_PDF_BYTES, PDF_TOO_LARGE_MESSAGE } from "@/lib/limits";

export type ExtractInput =
  | { method: "url"; url: string }
  | { method: "html"; html: string }
  | { method: "text"; text: string; title: string }
  | { method: "pdf"; base64: string; filename: string };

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
      case "html":
        if (!input.html.trim()) throw new Error("Paste some HTML first.");
        result = await extractFromHtml(input.html);
        break;
      case "text":
        if (!input.text.trim()) throw new Error("Paste some text first.");
        result = extractFromText(input.text, input.title.trim() || "Untitled");
        break;
      case "pdf": {
        const buffer = Buffer.from(input.base64, "base64");
        if (buffer.length > MAX_PDF_BYTES) throw new Error(PDF_TOO_LARGE_MESSAGE);
        result = await extractFromPdf(
          buffer,
          input.filename.replace(/\.pdf$/i, "") || "Untitled",
        );
        break;
      }
    }
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Extraction failed.",
    };
  }
}

export async function saveItem(data: {
  title: string;
  authorNames: string[];
  source: SourceType;
  sourceUrl: string | null;
  content: string;
  formatting?: Formatting;
}) {
  const userId = await requireUserId();
  const title = data.title.trim();
  const content = data.content.trim();
  if (!title) throw new Error("Title is required.");
  if (!content) throw new Error("Content is empty.");

  const authorNames = [...new Set(data.authorNames.map((n) => n.trim()).filter(Boolean))];

  const item = await prisma.item.create({
    data: {
      userId,
      title,
      source: data.source,
      sourceUrl: data.sourceUrl,
      content,
      formatting: data.formatting ?? undefined,
      authors: {
        connectOrCreate: authorNames.map((name) => ({
          where: { name },
          create: { name },
        })),
      },
    },
  });

  revalidatePath("/");
  redirect(`/items/${item.id}`);
}
