import { PrismaClient } from "@prisma/client";
import type { DataStore } from "../data-store";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Prisma-backed store for the local / offline product (MySQL or SQLite).
 */
export function createPrismaStore(client?: PrismaClient): DataStore {
  const prisma =
    client ??
    globalForPrisma.prisma ??
    new PrismaClient({
      log:
        process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma;
  }

  return {
    kind: "prisma",
    client: prisma,
  };
}

export function getPrismaClient(store: DataStore): PrismaClient {
  if (store.kind !== "prisma") {
    throw new Error("Expected a Prisma DataStore");
  }
  return store.client;
}
