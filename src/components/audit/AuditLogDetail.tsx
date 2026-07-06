import { Prisma } from "@prisma/client";
import { submissionStatusLabels, userRoleLabels } from "@/lib/constants";
import { AuditAction } from "@/lib/constants/audit-actions";
import type { SubmissionStatus, UserRole } from "@prisma/client";

function asRecord(details: Prisma.JsonValue): Record<string, unknown> {
  if (details && typeof details === "object" && !Array.isArray(details)) {
    return details as Record<string, unknown>;
  }
  return {};
}

export function formatAuditLogDetail(
  action: string,
  details: Prisma.JsonValue,
): string {
  const d = asRecord(details);

  switch (action) {
    case AuditAction.SUBMISSION_STATUS_CHANGED: {
      const oldStatus = d.oldStatus as SubmissionStatus | undefined;
      const newStatus = d.newStatus as SubmissionStatus | undefined;
      if (oldStatus && newStatus) {
        return `Status changed from ${submissionStatusLabels[oldStatus]} to ${submissionStatusLabels[newStatus]}`;
      }
      break;
    }
    case AuditAction.USER_CREATED: {
      const username = d.username as string | undefined;
      const role = d.role as UserRole | undefined;
      if (username && role) {
        return `Created user '${username}' with role ${userRoleLabels[role]}`;
      }
      break;
    }
    case AuditAction.USER_UPDATED: {
      const changedFields = d.changedFields as string[] | undefined;
      if (changedFields?.length) {
        return `Updated fields: ${changedFields.join(", ")}`;
      }
      break;
    }
    case AuditAction.USER_PASSWORD_CHANGED:
      return "Password was changed";
    case AuditAction.USER_ACTIVATED:
      return "User account activated";
    case AuditAction.USER_DEACTIVATED:
      return "User account deactivated";
    case AuditAction.FORM_PUBLISHED: {
      const version = d.version as number | undefined;
      if (version) return `Published version ${version}`;
      break;
    }
    case AuditAction.FORM_DRAFT_SAVED:
      return "Form draft saved";
    case AuditAction.FORM_CREATED:
      return "New form created";
    case AuditAction.FORM_DELETED:
      return "Form deleted";
    case AuditAction.SUBMISSION_CREATED:
      return "New form submission recorded";
    case AuditAction.SUBMISSION_UPDATED:
      return "Submission values updated";
    case AuditAction.USER_LOGIN:
      return "User signed in";
    case AuditAction.USER_LOGOUT:
      return "User signed out";
    case AuditAction.WORKFLOW_CREATED:
      return "Workflow created";
    case AuditAction.WORKFLOW_UPDATED:
      return "Workflow updated";
    case AuditAction.WORKFLOW_ARCHIVED:
      return "Workflow archived";
    case AuditAction.CASE_STARTED:
      return "Workflow case started";
    case AuditAction.CASE_COMPLETED:
      return "Workflow case completed";
    case AuditAction.PROCESS_COMPLETED:
      return "Process step completed";
    default:
      break;
  }

  const entries = Object.entries(d);
  if (entries.length === 0) return "No additional details";
  return entries.map(([k, v]) => `${k}: ${String(v)}`).join(" · ");
}

type AuditLogDetailProps = {
  action: string;
  details: Prisma.JsonValue;
};

export function AuditLogDetail({ action, details }: AuditLogDetailProps) {
  return (
    <p className="text-sm text-muted-foreground">
      {formatAuditLogDetail(action, details)}
    </p>
  );
}
