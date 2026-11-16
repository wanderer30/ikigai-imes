import { SubmissionStatus, UserRole } from "@prisma/client";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { isSharedAssemblyForm } from "@/lib/constants/shared-assembly-forms";

type FormNameSource = {
  formName?: string | null;
  formVersion?: { form?: { name: string } | null } | null;
};

function formNameOf(submission: FormNameSource): string | null {
  return submission.formName ?? submission.formVersion?.form?.name ?? null;
}

/** Admins edit anything. Others edit Pending / Needs Revision records they created, or any shared Assembly record. */
export function canEditSubmission(
  submission: { createdBy: string; status: SubmissionStatus } & FormNameSource,
  userId: string,
  role: UserRole,
): boolean {
  if (role === UserRole.ADMIN) return true;
  if (submission.createdBy !== userId && !isSharedAssemblyForm(formNameOf(submission))) {
    return false;
  }
  return (
    submission.status === SubmissionStatus.PENDING ||
    submission.status === SubmissionStatus.NEEDS_REVISION
  );
}

export const STATUS_CONFLICT_MESSAGE =
  "The status of this record was changed by someone else. Refresh the page and try again.";

export class StatusConflictError extends Error {
  constructor() {
    super(STATUS_CONFLICT_MESSAGE);
    this.name = "StatusConflictError";
  }
}

export const EDIT_FORBIDDEN_MESSAGE = "You do not have permission to edit this submission";

/**
 * Status written by a record save, decided from the stored status inside the
 * record lock. Only admins change status through a save, and only when the
 * status they loaded (`base`) is still current; otherwise the stored status stays.
 */
export function resolveSaveStatus(input: {
  role: UserRole;
  requested: SubmissionStatus;
  base: SubmissionStatus | undefined;
  current: SubmissionStatus;
}): SubmissionStatus {
  const { role, requested, current } = input;
  if (role !== UserRole.ADMIN) return current;
  const base = input.base ?? current;
  if (requested === base || requested === current) return current;
  if (current !== base) throw new StatusConflictError();
  return requested;
}

/** Admins and creators view a record; shared Assembly records are visible to every user. */
export function canViewSubmission(
  submission: { createdBy: string } & FormNameSource,
  userId: string,
  role: UserRole,
): boolean {
  return (
    role === UserRole.ADMIN ||
    submission.createdBy === userId ||
    isSharedAssemblyForm(formNameOf(submission))
  );
}

/** Hard delete is admin-only and never allowed for v2 Defect Loss Reports (cancel them instead). */
export function canDeleteSubmission(
  submission: { idempotencyKey?: string | null } & FormNameSource,
  role: UserRole,
): boolean {
  if (role !== UserRole.ADMIN) return false;
  return !(
    formNameOf(submission) === DEFECT_LOSS_REPORT_FORM_NAME && submission.idempotencyKey != null
  );
}
