/**
 * Shim so existing services can keep importing enums / Prisma types from
 * `@prisma/client` while the demo app has no Prisma dependency.
 */
export {
  UserRole,
  UserStatus,
  FormStatus,
  FieldType,
  SubmissionStatus,
} from "@mes/shared";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonObject
  | JsonArray;
export type JsonObject = { [key: string]: JsonValue };
export type JsonArray = JsonValue[];
export type InputJsonValue = JsonValue;

/** Minimal Prisma namespace stand-in for demo type-checking. */
/* eslint-disable @typescript-eslint/no-namespace */
export namespace Prisma {
  export type JsonValue =
    | string
    | number
    | boolean
    | null
    | { [key: string]: JsonValue }
    | JsonValue[];
  export type InputJsonValue = JsonValue;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export type FormSubmissionWhereInput = Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export type AuditLogWhereInput = Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export type FormWhereInput = Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export type UserWhereInput = Record<string, any>;
}

export type PrismaClient = never;
