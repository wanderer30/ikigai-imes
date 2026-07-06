export const AuditAction = {
  USER_LOGIN: "USER_LOGIN",
  USER_LOGOUT: "USER_LOGOUT",
  USER_CREATED: "USER_CREATED",
  USER_UPDATED: "USER_UPDATED",
  USER_ACTIVATED: "USER_ACTIVATED",
  USER_DEACTIVATED: "USER_DEACTIVATED",
  USER_PASSWORD_CHANGED: "USER_PASSWORD_CHANGED",
  FORM_CREATED: "FORM_CREATED",
  FORM_UPDATED: "FORM_UPDATED",
  FORM_PUBLISHED: "FORM_PUBLISHED",
  FORM_DELETED: "FORM_DELETED",
  FORM_DRAFT_SAVED: "FORM_DRAFT_SAVED",
  SUBMISSION_CREATED: "SUBMISSION_CREATED",
  SUBMISSION_UPDATED: "SUBMISSION_UPDATED",
  SUBMISSION_STATUS_CHANGED: "SUBMISSION_STATUS_CHANGED",
  SUBMISSION_DELETED: "SUBMISSION_DELETED",
  WORKFLOW_CREATED: "WORKFLOW_CREATED",
  WORKFLOW_UPDATED: "WORKFLOW_UPDATED",
  WORKFLOW_ARCHIVED: "WORKFLOW_ARCHIVED",
  CASE_STARTED: "CASE_STARTED",
  CASE_COMPLETED: "CASE_COMPLETED",
  PROCESS_COMPLETED: "PROCESS_COMPLETED",
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  USER_LOGIN: "Logged in",
  USER_LOGOUT: "Logged out",
  USER_CREATED: "Created user",
  USER_UPDATED: "Updated user",
  USER_ACTIVATED: "Activated user",
  USER_DEACTIVATED: "Deactivated user",
  USER_PASSWORD_CHANGED: "Changed password",
  FORM_CREATED: "Created form",
  FORM_UPDATED: "Updated form",
  FORM_PUBLISHED: "Published form",
  FORM_DELETED: "Deleted form",
  FORM_DRAFT_SAVED: "Saved draft",
  SUBMISSION_CREATED: "Submitted form",
  SUBMISSION_UPDATED: "Edited submission",
  SUBMISSION_STATUS_CHANGED: "Changed status",
  SUBMISSION_DELETED: "Deleted submission",
  WORKFLOW_CREATED: "Created workflow",
  WORKFLOW_UPDATED: "Updated workflow",
  WORKFLOW_ARCHIVED: "Archived workflow",
  CASE_STARTED: "Started workflow case",
  CASE_COMPLETED: "Completed workflow case",
  PROCESS_COMPLETED: "Completed process step",
};

export const AUDIT_ACTION_CATEGORIES = {
  Authentication: ["USER_LOGIN", "USER_LOGOUT"],
  "User Management": [
    "USER_CREATED",
    "USER_UPDATED",
    "USER_ACTIVATED",
    "USER_DEACTIVATED",
    "USER_PASSWORD_CHANGED",
  ],
  Forms: [
    "FORM_CREATED",
    "FORM_UPDATED",
    "FORM_PUBLISHED",
    "FORM_DELETED",
    "FORM_DRAFT_SAVED",
  ],
  Submissions: [
    "SUBMISSION_CREATED",
    "SUBMISSION_UPDATED",
    "SUBMISSION_STATUS_CHANGED",
    "SUBMISSION_DELETED",
  ],
  Workflows: [
    "WORKFLOW_CREATED",
    "WORKFLOW_UPDATED",
    "WORKFLOW_ARCHIVED",
    "CASE_STARTED",
    "CASE_COMPLETED",
    "PROCESS_COMPLETED",
  ],
} as const;

export type AuditActionCategory = keyof typeof AUDIT_ACTION_CATEGORIES;

export function getActionsForCategory(category?: string): string[] | undefined {
  if (!category || category === "all") return undefined;
  const actions =
    AUDIT_ACTION_CATEGORIES[category as AuditActionCategory];
  return actions ? [...actions] : undefined;
}
