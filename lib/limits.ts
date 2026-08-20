// PDFs no longer travel through a Server Action — the browser uploads them
// straight to Supabase Storage using a short-lived signed URL, so Vercel's
// hard ~4.5MB serverless request body limit doesn't apply to them any more
// (that limit is what previously capped uploads at 3MB). What's left is a
// product choice: big enough for a scientific paper with figures, small
// enough that a stray 200MB scan doesn't sit in the bucket.
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_LABEL = "25MB";
export const PDF_TOO_LARGE_MESSAGE = `This PDF is over the ${MAX_PDF_LABEL} upload limit — try a smaller file.`;
