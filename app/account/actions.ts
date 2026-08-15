"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { requireUserId } from "@/lib/supabase/dal";
import { isUsernameAvailable, updateProfile } from "@/lib/profile";
import { validateUsername } from "@/lib/username";

export async function checkUsernameAvailableForAccount(username: string): Promise<boolean> {
  const userId = await requireUserId();
  const trimmed = username.trim();
  if (validateUsername(trimmed)) return false;
  return isUsernameAvailable(trimmed, userId);
}

export async function updateAccount(formData: FormData) {
  const userId = await requireUserId();
  const username = (formData.get("username") as string).trim();
  const firstName = (formData.get("firstName") as string).trim();
  const lastName = (formData.get("lastName") as string).trim();

  const usernameError = validateUsername(username);
  if (usernameError) {
    redirect(`/account?error=${encodeURIComponent(usernameError)}`);
  }
  if (!firstName || !lastName) {
    redirect(`/account?error=${encodeURIComponent("First and last name are required.")}`);
  }
  if (!(await isUsernameAvailable(username, userId))) {
    redirect(`/account?error=${encodeURIComponent("That username is already taken.")}`);
  }

  try {
    await updateProfile({ id: userId, username, firstName, lastName });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      redirect(`/account?error=${encodeURIComponent("That username is already taken.")}`);
    }
    throw err;
  }

  revalidatePath("/", "layout");
  redirect("/account?success=1");
}
