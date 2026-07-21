import { SubmissionStatus, FormStatus, UserStatus, UserRole } from "@prisma/client";

export const submissionStatusLabels: Record<SubmissionStatus, string> = {
  PENDING: "Pending",
  DONE: "Done",
  NEEDS_REVISION: "Needs Revision",
  CANCELLED: "Cancelled",
};

export const formStatusLabels: Record<FormStatus, string> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
};

export const userStatusLabels: Record<UserStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

export const userRoleLabels: Record<UserRole, string> = {
  ADMIN: "Admin",
  STANDARD_USER: "Standard User",
};

export const fieldTypeLabels = {
  TEXT: "Text",
  NUMBER: "Number",
  DATE: "Date",
  DROPDOWN: "Dropdown",
  CHECKBOX: "Checkbox",
  TEXTAREA: "Text Area",
} as const;
