"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createProfile, isUsernameAvailable } from "@/lib/profile";
import { validateUsername } from "@/lib/username";
import {
  readProfileFields,
  redirectWithError,
  withUsernameConflict,
} from "@/lib/profile-form";

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const trimmed = username.trim();
  if (validateUsername(trimmed)) return false;
  return isUsernameAvailable(trimmed);
}

export async function signInWithPassword(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) redirectWithError("/login", error.message);

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signUpWithPassword(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const { username, firstName, lastName } = await readProfileFields(
    formData,
    "/signup",
  );

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { first_name: firstName, last_name: lastName } },
  });

  if (error) redirectWithError("/signup", error.message);
  if (!data.user) redirectWithError("/signup", "Could not create account.");

  // Read out here rather than inside the closure below: narrowing on a
  // property does not survive into a callback.
  const id = data.user.id;
  await withUsernameConflict("/signup", () =>
    createProfile({ id, username, firstName, lastName }),
  );

  if (!data.session) {
    redirect(
      `/login?message=${encodeURIComponent("Check your email to confirm your account, then sign in.")}`,
    );
  }

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signInWithGoogle() {
  const origin = (await headers()).get("origin");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });

  if (error || !data.url) {
    redirectWithError("/login", error?.message ?? "Could not sign in with Google.");
  }

  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
