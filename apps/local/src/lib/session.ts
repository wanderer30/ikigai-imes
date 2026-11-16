import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { isDeveloperUsername } from "@/lib/constants/developers";

export class PasswordChangeRequiredError extends Error {
  constructor(message = "Password change required") {
    super(message);
    this.name = "PasswordChangeRequiredError";
  }
}

export async function getSession() {
  return (await auth()) as Session | null;
}

function sessionNeedsPasswordChange(session: Session): boolean {
  return Boolean(
    session.user?.mustChangePassword || session.user?.passwordGateError,
  );
}

/**
 * Require an authenticated session that is allowed to use protected MES features.
 * Users flagged for forced password change are rejected.
 */
export async function requireAuth() {
  const session = (await auth()) as Session | null;
  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  if (sessionNeedsPasswordChange(session)) {
    throw new PasswordChangeRequiredError();
  }
  return session;
}

/**
 * Authenticated session for the password-change flow (and login audit).
 * Allows users who still must change their password.
 */
export async function requireAuthAllowPasswordChange() {
  const session = (await auth()) as Session | null;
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
