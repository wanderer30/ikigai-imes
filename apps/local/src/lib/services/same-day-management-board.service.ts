/**
 * Re-export + thin wrappers kept for existing imports.
 * Prefer ensureActiveManagementBoard / findActiveManagementBoard for new code.
 */
export {
  ensureActiveManagementBoard,
  findActiveManagementBoard,
  findLatestSameDayManagementBoardSubmission,
  archiveStaleActiveManagementBoards,
  type ActiveManagementBoard,
  type EnsureActiveBoardOptions,
  type SubmissionValueRow,
  type SameDaySubmission,
} from "@/lib/services/active-management-board.service";
