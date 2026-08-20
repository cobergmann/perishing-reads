import { createBrowserClient } from "@supabase/ssr";

// Only used for the direct-to-Storage PDF upload: the browser needs a
// Supabase client to PUT the file bytes at a signed URL. Authorisation
// rides in the upload token minted server-side, not in this client's
// session — everything else in the app talks to Supabase from the server.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
