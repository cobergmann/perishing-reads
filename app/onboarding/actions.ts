"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { requireUserId } from "@/lib/supabase/dal";
import { createProfile, isUsernameAvailable } from "@/lib/profile";
import { validateUsername } from "@/lib/username";

export async function completeProfile(formData: FormData) {
  const userId = await requireUserId();
  const username = (formData.get("username") as string).trim();
  const firstName = (formData.get("firstName") as string).trim();
  const lastName = (formData.get("lastName") as string).trim();

  const usernameError = validateUsername(username);
  if (usernameError) {
    redirect(`/onboarding?error=${encodeURIComponent(usernameError)}`);
  }
  if (!firstName || !lastName) {
    redirect(`/onboarding?error=${encodeURIComponent("First and last name are required.")}`);
  }
  if (!(await isUsernameAvailable(username))) {
    redirect(`/onboarding?error=${encodeURIComponent("That username is already taken.")}`);
  }

  try {
    await createProfile({ id: userId, username, firstName, lastName });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      redirect(`/onboarding?error=${encodeURIComponent("That username is already taken.")}`);
    }
    throw err;
  }

  revalidatePath("/", "layout");
  redirect("/");
}
