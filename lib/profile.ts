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

export async function getProfile(userId: string) {
  return prisma.profile.findUnique({ where: { id: userId } });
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
