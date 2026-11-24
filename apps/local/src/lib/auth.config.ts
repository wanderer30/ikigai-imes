import type { NextAuthConfig } from "next-auth";
import { applyAuthSessionClaims } from "@/lib/auth-session-claims";

/** Login, Auth.js, and device APIs (production-count + identify) skip user session. */
export function isUnauthenticatedPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/devices")
  );
}

/** Kept here (not in password-change-gate) so middleware never pulls Node fs/path/logger. */
export function isPasswordChangePath(pathname: string): boolean {
  return pathname === "/change-password" || pathname.startsWith("/change-password/");
}

export function sessionRequiresPasswordChange(auth: {
  user?: {
    mustChangePassword?: boolean;
    passwordGateError?: boolean;
  } | null;
}): boolean {
  return Boolean(
    auth.user?.mustChangePassword || auth.user?.passwordGateError,
  );
}

export type MiddlewareAuthDecision =
  | { type: "allow" }
  | { type: "deny" }
  | { type: "redirect"; pathname: string };

/**
 * Pure middleware authorization decision for password-change enforcement.
 * Kept free of Next request objects so unit tests can cover first-login loops.
 */
export function resolveMiddlewareAuthDecision(
  auth: {
    user?: {
      mustChangePassword?: boolean;
      passwordGateError?: boolean;
    } | null;
  } | null,
  pathname: string,
): MiddlewareAuthDecision {
  const isPublic = isUnauthenticatedPublicPath(pathname);
  const onChangePassword = isPasswordChangePath(pathname);

  if (!auth?.user && !isPublic) {
    return { type: "deny" };
  }

  if (auth?.user && pathname === "/login") {
    if (sessionRequiresPasswordChange(auth)) {
      return { type: "redirect", pathname: "/change-password" };
    }
    return { type: "redirect", pathname: "/dashboard" };
  }

  if (auth?.user && sessionRequiresPasswordChange(auth)) {
    if (onChangePassword || pathname.startsWith("/api/auth")) {
      return { type: "allow" };
    }
    return { type: "redirect", pathname: "/change-password" };
  }

  if (auth?.user && onChangePassword && !sessionRequiresPasswordChange(auth)) {
    return { type: "redirect", pathname: "/dashboard" };
  }

  return { type: "allow" };
}

export const authConfig = {
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    /**
     * Edge-safe: copies JWT custom claims onto session.user so middleware
     * `authorized` sees mustChangePassword the same way Node `auth()` does.
     */
    session: async ({ session, token }) => applyAuthSessionClaims(session, token),
    authorized({ auth, request }) {
      const decision = resolveMiddlewareAuthDecision(
        auth,
        request.nextUrl.pathname,
      );
      if (decision.type === "deny") {
        return false;
      }
      if (decision.type === "redirect") {
        return Response.redirect(new URL(decision.pathname, request.nextUrl));
      }
      return true;
    },
  },
} satisfies NextAuthConfig;
