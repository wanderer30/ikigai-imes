import { AuditAction, AUDIT_ACTION_LABELS } from "@/lib/constants/audit-actions";
import { cn } from "@/lib/utils";

function getActionColor(action: string): string {
  if (action === AuditAction.USER_LOGIN || action === AuditAction.USER_LOGOUT) {
    return "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400";
  }
  if (
    action === AuditAction.USER_CREATED ||
    action === AuditAction.USER_UPDATED ||
    action === AuditAction.USER_ACTIVATED ||
    action === AuditAction.USER_DEACTIVATED ||
    action === AuditAction.USER_PASSWORD_CHANGED
  ) {
    return "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-400";
  }
  if (action === AuditAction.USER_DELETED || action === AuditAction.FORM_DELETED) {
    return "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400";
  }
  if (action === AuditAction.FORM_PUBLISHED) {
    return "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400";
  }
  if (
    action === AuditAction.FORM_CREATED ||
    action === AuditAction.FORM_UPDATED ||
    action === AuditAction.FORM_DRAFT_SAVED
  ) {
    return "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400";
  }
  if (action === AuditAction.SUBMISSION_CREATED) {
    return "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400";
  }
  if (action === AuditAction.SUBMISSION_UPDATED) {
    return "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400";
  }
  if (action === AuditAction.SUBMISSION_STATUS_CHANGED) {
    return "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-400";
  }
  return "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400";
}

export function AuditActionBadge({
  action,
  className,
}: {
  action: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        getActionColor(action),
        className,
      )}
    >
      {AUDIT_ACTION_LABELS[action] ?? action}
    </span>
  );
}
