import { MANAGEMENT_BOARD_PREFILL_MAP } from "@/lib/constants/defect-loss-report";
import { findLatestSameDayManagementBoardSubmission } from "@/lib/services/same-day-management-board.service";

/**
 * Build optional prefill values from the user's latest Management Board submission
 * for the current production day (6:00 AM boundary).
 */
export async function getDefectLossReportPrefillValues(
  userId: string,
): Promise<Record<string, string>> {
  const submission = await findLatestSameDayManagementBoardSubmission(userId);
  if (!submission) return {};

  const prefill: Record<string, string> = {};

  for (const { field, value } of submission.values) {
    if (!value?.trim()) continue;
    const targetLabel = MANAGEMENT_BOARD_PREFILL_MAP[field.label];
    if (targetLabel) {
      prefill[targetLabel] = value;
    }
  }

  return prefill;
}
