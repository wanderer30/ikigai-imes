export type UserRole = "ADMIN" | "STANDARD_USER";
export type UserStatus = "ACTIVE" | "INACTIVE";
export type FormStatus = "DRAFT" | "PUBLISHED";
export type FieldType =
  | "TEXT"
  | "NUMBER"
  | "DATE"
  | "DROPDOWN"
  | "CHECKBOX"
  | "TEXTAREA";
export type SubmissionStatus =
  | "PENDING"
  | "DONE"
  | "NEEDS_REVISION"
  | "CANCELLED";

export const UserRole = {
  ADMIN: "ADMIN",
  STANDARD_USER: "STANDARD_USER",
} as const satisfies Record<UserRole, UserRole>;

export const UserStatus = {
  ACTIVE: "ACTIVE",
  INACTIVE: "INACTIVE",
} as const satisfies Record<UserStatus, UserStatus>;

export const FormStatus = {
  DRAFT: "DRAFT",
  PUBLISHED: "PUBLISHED",
} as const satisfies Record<FormStatus, FormStatus>;

export const FieldType = {
  TEXT: "TEXT",
  NUMBER: "NUMBER",
  DATE: "DATE",
  DROPDOWN: "DROPDOWN",
  CHECKBOX: "CHECKBOX",
  TEXTAREA: "TEXTAREA",
} as const satisfies Record<FieldType, FieldType>;

export const SubmissionStatus = {
  PENDING: "PENDING",
  DONE: "DONE",
  NEEDS_REVISION: "NEEDS_REVISION",
  CANCELLED: "CANCELLED",
} as const satisfies Record<SubmissionStatus, SubmissionStatus>;
