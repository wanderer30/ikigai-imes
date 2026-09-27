import type { NextAuthConfig } from "next-auth";

/** Login, Auth.js, and device APIs (production-count + identify) skip user session. */
export function isUnauthenticatedPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/devices")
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

      // Require a real user (JWT may be present but cleared after deactivate)
      if (!auth?.user && !isPublic) {
        return false;
      }

      if (auth?.user && pathname === "/login") {
        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      return true;
    },
  },
} satisfies NextAuthConfig;
