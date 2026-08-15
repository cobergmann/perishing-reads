// Vercel enforces a hard ~4.5MB request body limit on serverless functions,
// which isn't configurable from Next.js (see next.config.ts's serverActions
// bodySizeLimit — that only relaxes Next's own check, not Vercel's). PDFs are
// base64-encoded before upload (~33% larger), so the usable raw file size is
// well under 4.5MB. 3MB raw leaves headroom for the rest of the payload.
export const MAX_PDF_BYTES = 3 * 1024 * 1024;
export const MAX_PDF_LABEL = "3MB";
export const PDF_TOO_LARGE_MESSAGE = `This PDF is over the ${MAX_PDF_LABEL} upload limit — try a smaller file, or use "Paste text" to bring in the content instead.`;
