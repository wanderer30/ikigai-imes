import { FormStatus } from "@prisma/client";
import {
  getProductionDayKey,
  isSubmissionForProductionDay,
} from "@mes/shared";
import { db } from "@/lib/db";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";

export type SubmissionValueRow = {
  value: string | null;
  field: { label: string };
};

export type SameDaySubmission = {
  id: string;
  createdAt: Date;
  values: SubmissionValueRow[];
};

/**
 * Latest Management Board submission for this user on the given production day
 * (6:00 AM boundary). Shared by Assembly packet prefill paths.
 */
export async function findLatestSameDayManagementBoardSubmission(
  userId: string,
  productionDayKey: string = getProductionDayKey(),
  take = 20,
): Promise<SameDaySubmission | null> {
  const mgmtForm = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  if (!mgmtForm) return null;

  const submissions = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      formVersion: { formId: mgmtForm.id },
    },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      createdAt: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });

  const match = submissions.find((entry) =>
    isSubmissionForProductionDay(entry.values, entry.createdAt, productionDayKey),
  );

  return match ?? null;
}
