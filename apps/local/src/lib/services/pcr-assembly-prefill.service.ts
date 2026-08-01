import { FormStatus, SubmissionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
  MANAGEMENT_BOARD_FORM_NAME,
} from "@/lib/constants/management-board";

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

/** Pull shift totals from the latest DONE Management Board submission. */
export async function getPCRAssemblyPrefillFromManagementBoard(
  userId: string,
): Promise<PCRAssemblyShiftPrefill | null> {
  const mgmtForm = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  if (!mgmtForm) return null;

  const submission = await db.formSubmission.findFirst({
    where: {
      createdBy: userId,
      status: SubmissionStatus.DONE,
      formVersion: { formId: mgmtForm.id },
    },
    orderBy: { createdAt: "desc" },
    select: {
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });

  if (!submission) return null;

  return {
    shift1Completed: sumShiftSlotValues(submission.values, SHIFT_1_SLOTS, "Actual Sum"),
    shift1Defect: sumShiftSlotValues(submission.values, SHIFT_1_SLOTS, "Defective Qty"),
    shift2Completed: sumShiftSlotValues(submission.values, SHIFT_2_SLOTS, "Actual Sum"),
    shift2Defect: sumShiftSlotValues(submission.values, SHIFT_2_SLOTS, "Defective Qty"),
  };
}
