import { createClient } from "@/lib/supabase/server";

export const PDF_BUCKET = "pdfs";

export function isOwnedPath(userId: string, storagePath: string): boolean {
  return storagePath.startsWith(`${userId}/`);
}

// Objects are keyed by owning user so a single storage policy ("the first
// path segment must equal your auth uid") is enough to keep one user's
// uploads unreadable to everyone else. See supabase/storage-setup.sql.
export function pdfObjectPath(userId: string, fileName: string): string {
  const safe = fileName
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${userId}/${unique}-${safe || "document"}.pdf`;
}

// The browser can't be trusted to pick its own object path (it would let one
// user write into another's folder), so the path is minted server-side and
// handed back with a URL that authorises exactly that one upload. The URL is
// complete — the browser PUTs the file straight to it, with no Supabase
// client of its own.
export async function createPdfUploadTarget(userId: string, fileName: string) {
  const supabase = await createClient();
  const path = pdfObjectPath(userId, fileName);

  const { data, error } = await supabase.storage
    .from(PDF_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !data) {
    throw new Error(
      `Couldn't start the upload: ${error?.message ?? "unknown storage error"}`,
    );
  }

  return { path: data.path, signedUrl: data.signedUrl };
}

const READ_URL_TTL_SECONDS = 60 * 60;

// pdf.js fetches the file itself, so it needs a URL it can request directly.
// A signed read URL keeps the bucket private and keeps the bytes from being
// proxied through a serverless function on every page view.
export async function createPdfReadUrl(storagePath: string): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(PDF_BUCKET)
    .createSignedUrl(storagePath, READ_URL_TTL_SECONDS);

  if (error || !data) {
    throw new Error(
      `Couldn't open this PDF: ${error?.message ?? "unknown storage error"}`,
    );
  }

  return data.signedUrl;
}

export async function deletePdfObject(storagePath: string): Promise<void> {
  const supabase = await createClient();
  await supabase.storage.from(PDF_BUCKET).remove([storagePath]);
}
