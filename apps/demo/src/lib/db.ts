import bcrypt from "bcryptjs";
import {
  createCookieDb,
  createCookieStore,
  type CookieDb,
} from "@mes/store/cookie";
import type { DataStore } from "@mes/store";

const globalForDemo = globalThis as unknown as {
  demoPasswordHashes?: { admin: string; user: string };
};

async function getPasswordHashes() {
  if (globalForDemo.demoPasswordHashes) {
    return globalForDemo.demoPasswordHashes;
  }
  const [admin, user] = await Promise.all([
    bcrypt.hash("admin123", 12),
    bcrypt.hash("user123", 12),
  ]);
  globalForDemo.demoPasswordHashes = { admin, user };
  return globalForDemo.demoPasswordHashes;
}

/**
 * Cookie-backed DataStore for the Vercel demo.
 * Session cookies only — data is not retained after the browser session ends.
 */
export const dataStore: DataStore = createCookieStore({
  getPasswordHashes,
});

export async function getDb(): Promise<CookieDb> {
  if (dataStore.kind !== "cookie") {
    throw new Error("Demo app requires a cookie DataStore");
  }
  return createCookieDb(dataStore);
}

type ModelName = Exclude<keyof CookieDb, "$transaction" | "$flush">;

function modelDelegate(model: ModelName) {
  return new Proxy(
    {},
    {
      get(_t, method: string) {
        return async (...args: unknown[]) => {
          const real = await getDb();
          const delegate = real[model] as Record<
            string,
            (...a: unknown[]) => unknown
          >;
          const fn = delegate[method];
          if (typeof fn !== "function") {
            throw new Error(`Demo db.${model}.${method} is not a function`);
          }
          return fn.apply(delegate, args);
        };
      },
    },
  );
}

type TxClient = Omit<CookieDb, "$transaction" | "$flush">;

/**
 * Sync-looking `db` export compatible with existing Prisma service imports.
 * Each call opens the cookie document for the current request.
 */
export const db = {
  user: modelDelegate("user"),
  role: modelDelegate("role"),
  form: modelDelegate("form"),
  formVersion: modelDelegate("formVersion"),
  formSection: modelDelegate("formSection"),
  formField: modelDelegate("formField"),
  fieldOption: modelDelegate("fieldOption"),
  fieldValidationRule: modelDelegate("fieldValidationRule"),
  formSubmission: modelDelegate("formSubmission"),
  submissionValue: modelDelegate("submissionValue"),
  auditLog: modelDelegate("auditLog"),
  $transaction: async <T>(fn: (tx: TxClient) => Promise<T>): Promise<T> => {
    const real = await getDb();
    return real.$transaction(fn);
  },
  $flush: async () => {
    const real = await getDb();
    return real.$flush();
  },
} as unknown as CookieDb;

export async function resetDemoData() {
  if (dataStore.kind !== "cookie") return;
  await dataStore.reset();
}
