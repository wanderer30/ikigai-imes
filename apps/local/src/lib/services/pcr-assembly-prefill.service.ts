import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import { findLatestSameDayManagementBoardSubmission } from "@/lib/services/same-day-management-board.service";

function parseNumber(value: string | null | undefined): number {
  if (!value?.trim()) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sumShiftSlotValues(
  values: { value: string | null; field: { label: string } }[],
  slots: readonly string[],
  fieldSuffix: "Actual Sum" | "Defective Qty",
): number {
  if (fieldSuffix === "Actual Sum") {
    let lastSum = 0;
    for (const slot of slots) {
      const label = getSlotFieldLabel(slot, fieldSuffix);
      const match = values.find((v) => v.field.label === label);
      if (match?.value?.trim()) {
        lastSum = parseNumber(match.value);
      }
    }
    return lastSum;
  }

  let total = 0;
  for (const slot of slots) {
    const label = getSlotFieldLabel(slot, fieldSuffix);
    const match = values.find((v) => v.field.label === label);
    total += parseNumber(match?.value);
  }
  return total;
}

export type PCRAssemblyShiftPrefill = {
  shift1Completed: number;
  shift1Defect: number;
  shift2Completed: number;
  shift2Defect: number;
};

/** Pull shift totals from today's Management Board submission (6 AM production day). */
export async function getPCRAssemblyPrefillFromManagementBoard(
  userId: string,
): Promise<PCRAssemblyShiftPrefill | null> {
  const submission = await findLatestSameDayManagementBoardSubmission(userId);
  if (!submission) return null;

  return {
    shift1Completed: sumShiftSlotValues(submission.values, SHIFT_1_SLOTS, "Actual Sum"),
    shift1Defect: sumShiftSlotValues(submission.values, SHIFT_1_SLOTS, "Defective Qty"),
    shift2Completed: sumShiftSlotValues(submission.values, SHIFT_2_SLOTS, "Actual Sum"),
    shift2Defect: sumShiftSlotValues(submission.values, SHIFT_2_SLOTS, "Defective Qty"),
  };
}
