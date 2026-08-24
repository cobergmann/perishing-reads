"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/supabase/dal";
import { createProfile } from "@/lib/profile";
import { readProfileFields, withUsernameConflict } from "@/lib/profile-form";

export async function completeProfile(formData: FormData) {
  const userId = await requireUserId();
  const fields = await readProfileFields(formData, "/onboarding");

  await withUsernameConflict("/onboarding", () =>
    createProfile({ id: userId, ...fields }),
  );

  revalidatePath("/", "layout");
  redirect("/");
}
