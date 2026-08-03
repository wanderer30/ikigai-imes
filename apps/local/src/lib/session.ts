import { auth } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { isDeveloperUsername } from "@/lib/constants/developers";

export async function getSession() {
  return auth();
}

export async function requireAuth() {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  return session;
}

export async function requireAdmin() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    throw new Error("Forbidden");
  }
  return session;
}

export async function requireDeveloper() {
  const session = await requireAdmin();
  if (!isDeveloperUsername(session.user.username)) {
    throw new Error("Forbidden");
  }
  return session;
}

export function isAdmin(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function isDeveloper(role: UserRole, username: string | null | undefined) {
  return role === UserRole.ADMIN && isDeveloperUsername(username);
}
