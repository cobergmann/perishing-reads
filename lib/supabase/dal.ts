import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Deduped for the lifetime of one render pass. The root layout and the page
// below it both need the signed-in user, and before this they each built a
// Supabase client, re-read the cookie jar and re-verified the JWT to get the
// same answer. cache() collapses that to one resolution per request.
//
// It does not reach across into proxy.ts — that runs as its own invocation
// before the render starts, so its claims lookup is separate by construction.
export const getClaims = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ?? null;
});

export async function requireUserId(): Promise<string> {
  const claims = await getClaims();

  if (!claims?.sub) {
    redirect("/signup");
  }

  return claims.sub;
}
