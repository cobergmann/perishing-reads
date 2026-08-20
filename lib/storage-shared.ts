// Split out of lib/storage.ts so the browser can import it: that module
// pulls in the server Supabase client (and therefore next/headers), which
// can't be bundled into a Client Component.
export const PDF_BUCKET = "pdfs";
