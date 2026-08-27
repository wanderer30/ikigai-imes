import { FormStatus } from "@prisma/client";
import {
  getProductionDayKey,
  isSubmissionForProductionDay,
} from "@mes/shared";
import { db } from "@/lib/db";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { ASSEMBLY_DEDICATED_FORM_NAMES } from "@/lib/types/dedicated-form-edit";

/** Same ordered list as dedicated Assembly forms (single source of truth). */
export const ASSEMBLY_PACKET_FORM_NAMES = ASSEMBLY_DEDICATED_FORM_NAMES;

export type AssemblyPacketFormName = (typeof ASSEMBLY_PACKET_FORM_NAMES)[number];

export type AssemblyPacketSlot = {
  formName: AssemblyPacketFormName;
  shortLabel: string;
  formId: string | null;
  submissionId: string | null;
  extraCount: number;
};

export type AssemblyDayPacket = {
  productionDayKey: string;
  slots: AssemblyPacketSlot[];
};

const SHORT_LABELS: Record<AssemblyPacketFormName, string> = {
  [MANAGEMENT_BOARD_FORM_NAME]: "Management Board",
  [DEFECT_LOSS_REPORT_FORM_NAME]: "Defect Loss Report",
  [PCR_ASSEMBLY_FORM_NAME]: "PCR (Assembly)",
};

/**
 * For a user + production day, return the latest submission (if any) for each
 * Assembly paper form — a “packet” view of the day’s three sheets.
 */
export async function getAssemblyDayPacket(
  userId: string,
  productionDayKey: string = getProductionDayKey(),
): Promise<AssemblyDayPacket> {
  const forms = await db.form.findMany({
    where: {
      name: { in: [...ASSEMBLY_PACKET_FORM_NAMES] },
      status: FormStatus.PUBLISHED,
    },
    select: { id: true, name: true },
  });

  const formByName = new Map(forms.map((f) => [f.name, f.id]));
  const formIds = forms.map((f) => f.id);

  const submissions =
    formIds.length === 0
      ? []
      : await db.formSubmission.findMany({
          where: {
            createdBy: userId,
            formVersion: { formId: { in: formIds } },
          },
          orderBy: { createdAt: "desc" },
          take: 60,
          select: {
            id: true,
            createdAt: true,
            formVersion: { select: { formId: true, form: { select: { name: true } } } },
            values: {
              select: {
                value: true,
                field: { select: { label: true } },
              },
            },
          },
        });

  const slots: AssemblyPacketSlot[] = ASSEMBLY_PACKET_FORM_NAMES.map((formName) => {
    const formId = formByName.get(formName) ?? null;
    const matching = submissions.filter(
      (s) =>
        s.formVersion.form.name === formName &&
        isSubmissionForProductionDay(s.values, s.createdAt, productionDayKey),
    );
    const latest = matching[0] ?? null;
    return {
      formName,
      shortLabel: SHORT_LABELS[formName],
      formId,
      submissionId: latest?.id ?? null,
      extraCount: Math.max(0, matching.length - 1),
    };
  });

  return { productionDayKey, slots };
}

/** Latest same-day submission for one form by this user (for soft duplicate warning). */
export async function findSameProductionDaySubmission(
  userId: string,
  formId: string,
  productionDayKey: string,
): Promise<{ id: string } | null> {
  const submissions = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      formVersion: { formId },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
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

  const match = submissions.find((s) =>
    isSubmissionForProductionDay(s.values, s.createdAt, productionDayKey),
  );
  return match ? { id: match.id } : null;
}
