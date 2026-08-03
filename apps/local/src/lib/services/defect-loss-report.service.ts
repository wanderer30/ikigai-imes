import { FormStatus } from "@prisma/client";
import {
  getProductionDayKey,
  isSubmissionForProductionDay,
} from "@mes/shared";
import { db } from "@/lib/db";
import { MANAGEMENT_BOARD_PREFILL_MAP } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";

/**
 * Build optional prefill values from the user's latest Management Board submission
 * for the current production day (6:00 AM boundary).
 */
export async function getDefectLossReportPrefillValues(
  userId: string,
): Promise<Record<string, string>> {
  const mgmtForm = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  if (!mgmtForm) return {};

  const productionDayKey = getProductionDayKey();

  const submissions = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      formVersion: { formId: mgmtForm.id },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      createdAt: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });

  const submission = submissions.find((entry) =>
    isSubmissionForProductionDay(entry.values, entry.createdAt, productionDayKey),
  );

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
