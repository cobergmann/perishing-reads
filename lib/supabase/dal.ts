import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireUserId(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims?.sub) {
    redirect("/login");
  }

  return claims.sub;
}
