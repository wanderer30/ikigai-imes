import { FormStatus, SubmissionStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  MANAGEMENT_BOARD_PREFILL_MAP,
} from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";

/**
 * Build optional prefill values from the user's latest DONE Management Board submission.
 * Returns labels keyed for the Defect Loss Report form fields.
 */
export async function getDefectLossReportPrefillValues(
  userId: string,
): Promise<Record<string, string>> {
  const mgmtForm = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  if (!mgmtForm) return {};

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
