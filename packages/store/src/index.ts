export type { DataStore } from "./data-store";
export { isCookieStore, isPrismaStore } from "./data-store";
export type {
  StoreDocument,
  UserRecord,
  FormRecord,
  FormSubmissionRecord,
  AuditLogRecord,
} from "./types";
export {
  emptyDocument,
  DemoStorageFullError,
} from "./types";
export { createId, nowIso } from "./ids";

// Cookie + Prisma live in separate entry points so the demo never bundles Prisma:
//   @mes/store/cookie
//   @mes/store/prisma
