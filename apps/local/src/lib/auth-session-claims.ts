import type { UserRole } from "@prisma/client";
import type { Session } from "next-auth";
import type { JWT } from "next-auth/jwt";

/**
 * Edge-safe mapping of JWT custom claims onto `session.user`.
 * Used by middleware (`auth.config`) and the Node Auth.js instance (`auth.ts`)
 * so both agree on `mustChangePassword` / `passwordGateError`.
 * No database or filesystem access.
 */
export function applyAuthSessionClaims(
  session: Session,
  token: JWT,
): Session {
  if (!token.id) {
    return { ...session, user: undefined as never, expires: session.expires };
  }
  if (session.user) {
    session.user.id = token.id as string;
    session.user.username = token.username as string;
    session.user.role = token.role as UserRole;
    session.user.mustChangePassword = Boolean(token.mustChangePassword);
    session.user.passwordGateError = Boolean(token.passwordGateError);
  }
  return session;
}
