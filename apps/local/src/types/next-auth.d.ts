import { UserRole } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username: string;
      role: UserRole;
      mustChangePassword?: boolean;
      passwordGateError?: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    username: string;
    role: UserRole;
    mustChangePassword?: boolean;
    passwordGateError?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    username: string;
    role: UserRole;
    mustChangePassword?: boolean;
    passwordGateError?: boolean;
    roleCheckedAt?: number;
  }
}
