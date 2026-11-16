import { FormStatus, type PrismaClient, type SubmissionStatus } from "@prisma/client";
import {
  DATE_FIELD_LABELS,
  getProductionDayKey,
  getSubmissionDateFromValues,
} from "@mes/shared";
import {
  fgTotalFromValues,
  formatLineLabel,
  hasAmbiguousCanonicalLineIdentity,
  ipTotalFromValues,
  listAvailableLines,
  normalizeLineKey,
  pickCanonicalPcrForLine,
  type AvailableLine,
} from "@/lib/assembly/shared-records";
import {
  DuplicateCanonicalLineError,
  standardAvailableLines,
  toStandardAssemblyLineKey,
  type StandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DLR_V2_FIELD_LABELS,
  HEADER_FIELD_LABELS as DLR_LABELS,
} from "@/lib/constants/defect-loss-report";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { decorateAssemblyMetadata } from "@/lib/services/defect-loss-report.service";
import { db } from "@/lib/db";
import type { PcrSourceInfo } from "@/lib/types/dedicated-form-edit";

export type { AvailableLine };

const DATE_LABELS: string[] = [...DATE_FIELD_LABELS];

export async function getAvailableLines(
  productionDayKey: string = getProductionDayKey(),
  client: PrismaClient = db,
): Promise<AvailableLine[]> {
  return listAvailableLines(productionDayKey, client);
}

export type SharedPcrRecord = {
  id: string;
  status: SubmissionStatus;
  updatedAt: string;
  createdBy: string;
  productionDayKey: string;
  /** Prefill source line; `undefined` when not recorded (legacy PCR). */
  sourceLineKey: string | null | undefined;
  valuesByLabel: Record<string, string>;
};

export type FindSharedPcrOptions = {
  /** When true, ambiguous duplicate canonical identities throw instead of returning null. */
  throwOnAmbiguous?: boolean;
};

/**
 * Shared PCR for (production day, standard assembly line). Legacy / unassigned
 * PCRs are never returned here — open them from Records for manual review.
 */
export async function findSharedPcrForDayAndLine(
  productionDayKey: string,
  lineKey: string | null | undefined,
  client: PrismaClient = db,
  options: FindSharedPcrOptions = {},
): Promise<SharedPcrRecord | null> {
  const standard = toStandardAssemblyLineKey(lineKey);
  if (!standard) return null;

  const form = await client.form.findFirst({
    where: { name: PCR_ASSEMBLY_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!form) return null;

  const select = {
    id: true,
    status: true,
    createdBy: true,
    createdAt: true,
    updatedAt: true,
    productionDayKey: true,
    productionLineKey: true,
    values: {
      where: { field: { label: { in: DATE_LABELS } } },
      select: { value: true, field: { select: { label: true } } },
    },
  } as const;
  const keyed = await client.formSubmission.findMany({
    where: { productionDayKey, formVersion: { formId: form.id } },
    select,
  });
  if (hasAmbiguousCanonicalLineIdentity(keyed, productionDayKey, standard)) {
    if (options.throwOnAmbiguous) {
      throw new DuplicateCanonicalLineError(
        standard,
        keyed
          .filter((row) => toStandardAssemblyLineKey(row.productionLineKey) === standard)
          .map((row) => normalizeLineKey(row.productionLineKey) ?? ""),
        `Multiple Production Control Records map to Assembly Line ${standard}. Review them manually before continuing.`,
      );
    }
    return null;
  }
  const canonical = pickCanonicalPcrForLine(keyed, productionDayKey, standard);
  if (!canonical) return null;

  const values = await client.submissionValue.findMany({
    where: { submissionId: canonical.id },
    select: { value: true, field: { select: { label: true } } },
  });
  const storedByLabel: Record<string, string> = {};
  for (const row of values) storedByLabel[row.field.label] = row.value ?? "";
  const decorated = await decorateAssemblyMetadata({
    productionDayKey: canonical.productionDayKey,
    lineKey: canonical.productionLineKey,
    valuesByLabel: storedByLabel,
    form: "pcr",
    lineFallback: formatLineLabel(canonical.productionLineKey),
  });

  return {
    id: canonical.id,
    status: canonical.status,
    updatedAt: canonical.updatedAt.toISOString(),
    createdBy: canonical.createdBy,
    productionDayKey,
    sourceLineKey: toStandardAssemblyLineKey(canonical.productionLineKey) ?? normalizeLineKey(canonical.productionLineKey),
    valuesByLabel: decorated.valuesByLabel,
  };
}

/** @deprecated Prefer {@link findSharedPcrForDayAndLine}; day-only lookup is ambiguous under three lines. */
export async function findSharedPcrForDay(
  productionDayKey: string = getProductionDayKey(),
  client: PrismaClient = db,
): Promise<SharedPcrRecord | null> {
  return findSharedPcrForDayAndLine(productionDayKey, "1", client);
}

/** Standard three-line selector options with hasBoard from today's PMB keys. */
export async function getStandardAvailableLines(
  productionDayKey: string = getProductionDayKey(),
  client: PrismaClient = db,
): Promise<AvailableLine[]> {
  const lines = await listAvailableLines(productionDayKey, client);
  return standardAvailableLines(lines.map((line) => line.lineKey));
}

export type { StandardAssemblyLineKey };

type PcrSourceRow = {
  productionDayKey: string | null;
  productionLineKey: string | null;
  createdAt: Date;
  values: Array<{ fieldId: string; value: string | null }>;
  formVersion: { fields: Array<{ id: string; label: string }> };
};

function pcrRecordDayKey(row: PcrSourceRow): string {
  if (row.productionDayKey) return row.productionDayKey;
  const labelById = new Map(row.formVersion.fields.map((f) => [f.id, f.label]));
  const labelled = row.values.map((v) => ({
    value: v.value ?? "",
    field: { label: labelById.get(v.fieldId) ?? "" },
  }));
  const date = getSubmissionDateFromValues(labelled)?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : getProductionDayKey(row.createdAt);
}

/** Records view/edit of a PCR: stored source line; reference lines only in Edit. */
export async function getPcrRecordSource(
  row: PcrSourceRow,
  options: { includeLines: boolean },
  client: PrismaClient = db,
): Promise<PcrSourceInfo> {
  const productionDayKey = pcrRecordDayKey(row);
  return {
    sourceLineKey: row.productionDayKey ? normalizeLineKey(row.productionLineKey) : undefined,
    productionDayKey,
    availableLines: options.includeLines
      ? await getStandardAvailableLines(productionDayKey, client)
      : [],
  };
}

export type DefectEventListItem = {
  id: string;
  reportedAt: string;
  slotLabel: string;
  shift: string;
  lineKey: string | null;
  fgTotal: number;
  ipTotal: number;
  reporterName: string;
  createdBy: string;
  status: SubmissionStatus;
  updatedAt: string;
};

/** v2 DLR events for a production day across all users, newest first. */
export async function listDefectEventsForDay(
  productionDayKey: string = getProductionDayKey(),
  client: PrismaClient = db,
): Promise<DefectEventListItem[]> {
  const rows = await client.formSubmission.findMany({
    where: {
      productionDayKey,
      idempotencyKey: { not: null },
      formVersion: { form: { name: DEFECT_LOSS_REPORT_FORM_NAME } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      status: true,
      createdBy: true,
      updatedAt: true,
      productionLineKey: true,
      creator: { select: { fullName: true } },
      values: { select: { value: true, field: { select: { label: true } } } },
    },
  });

  return rows.map((row) => {
    const get = (label: string) => row.values.find((v) => v.field.label === label)?.value ?? "";
    return {
      id: row.id,
      reportedAt: get(DLR_V2_FIELD_LABELS.reportedAt),
      slotLabel: get(DLR_V2_FIELD_LABELS.pmbSlot),
      shift: get(DLR_LABELS.shift),
      lineKey: normalizeLineKey(row.productionLineKey),
      fgTotal: fgTotalFromValues(row.values),
      ipTotal: ipTotalFromValues(row.values),
      reporterName: row.creator.fullName,
      createdBy: row.createdBy,
      status: row.status,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}
