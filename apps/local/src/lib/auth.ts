import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { UserStatus } from "@prisma/client";
import { authConfig } from "@/lib/auth.config";
import { applyAuthSessionClaims } from "@/lib/auth-session-claims";
import { evaluatePasswordChangeGate } from "@/lib/auth/password-change-gate";
import { db } from "@/lib/db";
import { createLogger } from "@/lib/logger";
import { loginSchema } from "@/lib/validation/auth.schema";

const log = createLogger("auth");

/** Re-check role/status / password gate from DB at most every 60s per JWT. */
const ROLE_REFRESH_MS = 60_000;

export const { handlers, signIn, signOut, auth, unstable_update } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          log.warn("Login rejected: invalid input shape");
          return null;
        }

        const user = await db.user.findUnique({
          where: { username: parsed.data.username },
        });

        if (!user || user.status !== UserStatus.ACTIVE) {
          log.warn("Login failed: unknown user or inactive", {
            username: parsed.data.username,
          });
          return null;
        }

        const valid = await bcrypt.compare(
          parsed.data.password,
          user.passwordHash,
        );
        if (!valid) {
          log.warn("Login failed: bad password", {
            username: parsed.data.username,
            userId: user.id,
          });
          return null;
        }

        const gate = await evaluatePasswordChangeGate({
          username: user.username,
          plaintextPassword: parsed.data.password,
          passwordHash: user.passwordHash,
        });

        log.info("Login succeeded", {
          username: user.username,
          userId: user.id,
          role: user.role,
          mustChangePassword: gate.mustChangePassword,
          passwordGateError: gate.passwordGateError,
        });

        return {
          id: user.id,
          name: user.fullName,
          email: user.username,
          username: user.username,
          role: user.role,
          mustChangePassword: gate.mustChangePassword,
          passwordGateError: gate.passwordGateError,
        };
      },
    }),
  ],
  callbacks: {
    // Keep authorized from the edge config; do not spread the whole callbacks
    // object (that tightens JWT invalidate typing without changing runtime).
    authorized: authConfig.callbacks.authorized,
    jwt: async ({ token, user, trigger, session }) => {
      if (trigger === "update" && session?.user) {
        if (typeof session.user.mustChangePassword === "boolean") {
          token.mustChangePassword = session.user.mustChangePassword;
        }
        if (typeof session.user.passwordGateError === "boolean") {
          token.passwordGateError = session.user.passwordGateError;
        }
      }

      if (user) {
        token.id = user.id!;
        token.username = user.username;
        token.role = user.role;
        token.mustChangePassword = Boolean(user.mustChangePassword);
        token.passwordGateError = Boolean(user.passwordGateError);
        token.roleCheckedAt = Date.now();
        return token;
      }

      const userId = token.id as string | undefined;
      const lastCheck = typeof token.roleCheckedAt === "number" ? token.roleCheckedAt : 0;
      if (userId && Date.now() - lastCheck >= ROLE_REFRESH_MS) {
        try {
          const dbUser = await db.user.findUnique({
            where: { id: userId },
            select: {
              role: true,
              status: true,
              username: true,
              passwordHash: true,
            },
          });
          token.roleCheckedAt = Date.now();
          if (!dbUser || dbUser.status !== UserStatus.ACTIVE) {
            log.warn("Session invalidated: user missing or inactive", { userId });
            // Session callback treats missing token.id as signed-out.
            return {
              ...token,
              id: undefined,
              role: undefined,
              username: undefined,
              mustChangePassword: undefined,
              passwordGateError: undefined,
            } as unknown as typeof token;
          }
          token.role = dbUser.role;
          token.username = dbUser.username;
          const gate = await evaluatePasswordChangeGate({
            username: dbUser.username,
            passwordHash: dbUser.passwordHash,
          });
          token.mustChangePassword = gate.mustChangePassword;
          token.passwordGateError = gate.passwordGateError;
        } catch (error) {
          log.error("Failed to refresh JWT role/status from DB", {
            userId,
            err: error instanceof Error ? error : { message: String(error) },
          });
        }
      }

      return token;
    },
    session: async ({ session, token }) => applyAuthSessionClaims(session, token),
  },
});
