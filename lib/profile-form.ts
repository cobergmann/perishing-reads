import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { isUsernameAvailable } from "@/lib/profile";
import { validateUsername } from "@/lib/username";

// Sign-up, onboarding and the account page post the same three fields and
// check them the same way. Each carried its own copy, differing only in which
// page the complaint is shown back on — so "That username is already taken."
// was written five times across the three, and a rule added to one of them
// would have had to be remembered in the other two.

const USERNAME_TAKEN = "That username is already taken.";

export function redirectWithError(page: string, message: string): never {
  redirect(`${page}?error=${encodeURIComponent(message)}`);
}

export type ProfileFields = {
  username: string;
  firstName: string;
  lastName: string;
};

// Returns the fields, or sends the user back to `page` with the reason.
// `excludeUserId` is the account page editing its own profile, where the
// username already in the row is not a clash.
export async function readProfileFields(
  formData: FormData,
  page: string,
  excludeUserId?: string,
): Promise<ProfileFields> {
  const username = String(formData.get("username") ?? "").trim();
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();

  const usernameError = validateUsername(username);
  if (usernameError) redirectWithError(page, usernameError);
  if (!firstName || !lastName) {
    redirectWithError(page, "First and last name are required.");
  }
  if (!(await isUsernameAvailable(username, excludeUserId))) {
    redirectWithError(page, USERNAME_TAKEN);
  }

  return { username, firstName, lastName };
}

// The availability check above is a read, so two sign-ups claiming the same
// username can both pass it and the unique index is what actually decides.
// The loser gets the message the check would have given rather than a crash.
export async function withUsernameConflict<T>(
  page: string,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      redirectWithError(page, USERNAME_TAKEN);
    }
    throw err;
  }
}
