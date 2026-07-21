import { SubmissionStatus, UserRole } from "@prisma/client";

export function canEditSubmission(
  submission: { createdBy: string; status: SubmissionStatus },
  userId: string,
  role: UserRole,
): boolean {
  if (role === UserRole.ADMIN) return true;
  if (submission.createdBy !== userId) return false;
  return (
    submission.status === SubmissionStatus.PENDING ||
    submission.status === SubmissionStatus.NEEDS_REVISION
  );
}

export function canViewSubmission(
  submission: { createdBy: string },
  userId: string,
  role: UserRole,
): boolean {
  return role === UserRole.ADMIN || submission.createdBy === userId;
}
