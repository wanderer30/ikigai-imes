import type { PrismaClient } from "@prisma/client";
import type { StoreDocument } from "./types";

/**
 * Unified data-store contract.
 * - PrismaStore: durable MySQL/SQLite for the local / offline product
 * - CookieStore: ephemeral session-cookie JSON for the Vercel demo
 */
export type DataStore =
  | {
      kind: "prisma";
      client: PrismaClient;
    }
  | {
      kind: "cookie";
      load: () => Promise<StoreDocument>;
      save: (doc: StoreDocument) => Promise<void>;
      reset: () => Promise<StoreDocument>;
      clear: () => Promise<void>;
    };

export function isPrismaStore(
  store: DataStore,
): store is Extract<DataStore, { kind: "prisma" }> {
  return store.kind === "prisma";
}

export function isCookieStore(
  store: DataStore,
): store is Extract<DataStore, { kind: "cookie" }> {
  return store.kind === "cookie";
}
