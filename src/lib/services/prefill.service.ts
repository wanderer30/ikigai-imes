import { SubmissionStatus } from "@prisma/client";
import { db } from "@/lib/db";

export async function getPrefillValues(
  caseId: string,
  targetFormVersionId: string,
): Promise<Record<string, string>> {
  const doneInstances = await db.processInstance.findMany({
    where: {
      caseId,
      status: "DONE",
      submissionId: { not: null },
      submission: { status: SubmissionStatus.DONE },
    },
    include: {
      submission: {
        include: {
          values: {
            include: { field: { select: { label: true } } },
          },
        },
      },
    },
  });

  const labelToValue = new Map<string, string>();
  for (const instance of doneInstances) {
    for (const sv of instance.submission?.values ?? []) {
      const key = sv.field.label.trim().toLowerCase();
      if (sv.value?.trim()) {
        labelToValue.set(key, sv.value);
      }
    }
  }

  const targetFields = await db.formField.findMany({
    where: { formVersionId: targetFormVersionId },
    select: { id: true, label: true },
  });

  const result: Record<string, string> = {};
  for (const field of targetFields) {
    const key = field.label.trim().toLowerCase();
    const value = labelToValue.get(key);
    if (value !== undefined) {
      result[field.id] = value;
    }
  }

  return result;
}

export async function getPreviousSubmissionSummaries(caseId: string) {
  const instances = await db.processInstance.findMany({
    where: {
      caseId,
      status: "DONE",
      submissionId: { not: null },
    },
    orderBy: { updatedAt: "asc" },
    include: {
      process: { select: { name: true } },
      submission: {
        include: {
          values: {
            include: { field: { select: { label: true } } },
          },
        },
      },
    },
  });

  return instances.map((inst) => ({
    processName: inst.process.name,
    values: (inst.submission?.values ?? []).map((v) => ({
      label: v.field.label,
      value: v.value || "—",
    })),
  }));
}
