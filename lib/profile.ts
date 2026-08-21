import { cache } from "react";
import { prisma } from "@/lib/prisma";

export async function isUsernameAvailable(
  username: string,
  excludeUserId?: string,
): Promise<boolean> {
  const existing = await prisma.profile.findUnique({
    where: { usernameLower: username.toLowerCase() },
    select: { id: true },
  });
  if (!existing) return true;
  return existing.id === excludeUserId;
}

// Cached per render pass so a layout and a page can both ask for the profile
// without paying for two round trips to the database.
export const getProfile = cache(async (userId: string) => {
  return prisma.profile.findUnique({ where: { id: userId } });
});

// proxy.ts only ever asks "has this user onboarded yet?", so it selects one
// column instead of dragging the whole row across the wire on every request.
export async function profileExists(userId: string): Promise<boolean> {
  const profile = await prisma.profile.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  return profile !== null;
}

export async function createProfile(params: {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
}) {
  return prisma.profile.create({
    data: {
      id: params.id,
      username: params.username,
      usernameLower: params.username.toLowerCase(),
      firstName: params.firstName,
      lastName: params.lastName,
    },
  });
}

export async function updateProfile(params: {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
}) {
  return prisma.profile.update({
    where: { id: params.id },
    data: {
      username: params.username,
      usernameLower: params.username.toLowerCase(),
      firstName: params.firstName,
      lastName: params.lastName,
    },
  });
}
