export const AuditAction = {
  USER_LOGIN: "USER_LOGIN",
  USER_LOGOUT: "USER_LOGOUT",
  USER_CREATED: "USER_CREATED",
  USER_UPDATED: "USER_UPDATED",
  USER_ACTIVATED: "USER_ACTIVATED",
  USER_DEACTIVATED: "USER_DEACTIVATED",
  USER_DELETED: "USER_DELETED",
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
  DEVICE_PRODUCTION_COUNT: "DEVICE_PRODUCTION_COUNT",
  PMB_DEFECT_RECALCULATED: "PMB_DEFECT_RECALCULATED",
  PMB_DUPLICATE_ARCHIVED: "PMB_DUPLICATE_ARCHIVED",
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  USER_LOGIN: "Logged in",
  USER_LOGOUT: "Logged out",
  USER_CREATED: "Created user",
  USER_UPDATED: "Updated user",
  USER_ACTIVATED: "Activated user",
  USER_DEACTIVATED: "Deactivated user",
  USER_DELETED: "Deleted user",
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
  DEVICE_PRODUCTION_COUNT: "Device production count",
  PMB_DEFECT_RECALCULATED: "Recalculated PMB defective qty",
  PMB_DUPLICATE_ARCHIVED: "Archived duplicate PMB",
};

export const AUDIT_ACTION_CATEGORIES = {
  Authentication: ["USER_LOGIN", "USER_LOGOUT"],
  "User Management": [
    "USER_CREATED",
    "USER_UPDATED",
    "USER_ACTIVATED",
    "USER_DEACTIVATED",
    "USER_DELETED",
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
    "PMB_DEFECT_RECALCULATED",
    "PMB_DUPLICATE_ARCHIVED",
  ],
  Devices: ["DEVICE_PRODUCTION_COUNT"],
} as const;

export type AuditActionCategory = keyof typeof AUDIT_ACTION_CATEGORIES;

export function getActionsForCategory(category?: string): string[] | undefined {
  if (!category || category === "all") return undefined;
  const actions =
    AUDIT_ACTION_CATEGORIES[category as AuditActionCategory];
  return actions ? [...actions] : undefined;
}
