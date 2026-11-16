import type { NextAuthConfig } from "next-auth";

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

function sessionRequiresPasswordChange(auth: {
  user?: {
    mustChangePassword?: boolean;
    passwordGateError?: boolean;
  } | null;
}): boolean {
  return Boolean(
    auth.user?.mustChangePassword || auth.user?.passwordGateError,
  );
}

export const authConfig = {
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isPublic = isUnauthenticatedPublicPath(pathname);
      const onChangePassword = isPasswordChangePath(pathname);

      // Require a real user (JWT may be present but cleared after deactivate)
      if (!auth?.user && !isPublic) {
        return false;
      }

      if (auth?.user && pathname === "/login") {
        if (sessionRequiresPasswordChange(auth)) {
          return Response.redirect(new URL("/change-password", request.nextUrl));
        }
        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      if (auth?.user && sessionRequiresPasswordChange(auth)) {
        if (onChangePassword || pathname.startsWith("/api/auth")) {
          return true;
        }
        return Response.redirect(new URL("/change-password", request.nextUrl));
      }

      if (auth?.user && onChangePassword && !sessionRequiresPasswordChange(auth)) {
        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      return true;
    },
  },
} satisfies NextAuthConfig;
