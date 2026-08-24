"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/supabase/dal";
import { isUsernameAvailable, updateProfile } from "@/lib/profile";
import { validateUsername } from "@/lib/username";
import { readProfileFields, withUsernameConflict } from "@/lib/profile-form";

export async function checkUsernameAvailableForAccount(username: string): Promise<boolean> {
  const userId = await requireUserId();
  const trimmed = username.trim();
  if (validateUsername(trimmed)) return false;
  return isUsernameAvailable(trimmed, userId);
}

export async function updateAccount(formData: FormData) {
  const userId = await requireUserId();
  // The username already on this row is the user's own, not a clash.
  const fields = await readProfileFields(formData, "/account", userId);

  await withUsernameConflict("/account", () =>
    updateProfile({ id: userId, ...fields }),
  );

  revalidatePath("/", "layout");
  redirect("/account?success=1");
}
