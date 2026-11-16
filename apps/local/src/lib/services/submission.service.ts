import {
  FieldType,
  SubmissionStatus,
  UserRole,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import { resolvePcrCreateDay, resolvePcrSourceLine } from "@/lib/assembly/pcr-create-rules";
import { preparePcrValues } from "@/lib/assembly/pcr-quantities";
import {
  DLR_STORED_METADATA,
  PCR_STORED_METADATA,
  missingRequiredMetadataMessage,
  storedMetadataEntries,
  type AssemblyMetadata,
} from "@/lib/assembly/pmb-metadata";
import { loadSharedAssemblyMetadata } from "@/lib/services/defect-loss-report.service";

const DLR_METADATA_LABELS = new Set(
  Object.values(DLR_STORED_METADATA).filter((label): label is string => Boolean(label)),
);
const PCR_METADATA_LABELS = new Set(
  Object.values(PCR_STORED_METADATA).filter((label): label is string => Boolean(label)),
);
import { recordLineLabel } from "@/lib/assembly/record-line-label";
import {
  INVALID_LINE_KEY_MESSAGE,
  isDefectTotalLabel,
  isValidLineKey,
  normalizeLineKey,
  recalculateDefectTotals,
} from "@/lib/assembly/shared-records";
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DLR_CAPTURED_FIELD_LABELS,
} from "@/lib/constants/defect-loss-report";
import {
  HEADER_FIELD_LABELS as PMB_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
} from "@/lib/constants/management-board";
import {
  PCR_ASSEMBLY_FIELD_LABELS,
  PCR_ASSEMBLY_FORM_NAME,
} from "@/lib/constants/production-control-record-assembly";
import { SHARED_ASSEMBLY_FORM_NAMES } from "@/lib/constants/shared-assembly-forms";
import { db } from "@/lib/db";
import {
  EDIT_FORBIDDEN_MESSAGE,
  canEditSubmission,
  canViewSubmission,
  resolveSaveStatus,
} from "@/lib/submission-access";
import {
  createManagementBoardGuarded,
  createPcrGuarded,
  SharedRecordExistsError,
} from "@/lib/services/assembly-companion-create.service";
import {
  lockedTransactionOptions,
  withLockRetry,
  type LockRetryOptions,
} from "@/lib/services/assembly-record-lock";
import { groupVersionIntoSections } from "@/lib/services/form-sections";
import { reportOwnsDefectCells } from "@/lib/assembly/manual-defect-entry";
import {
  createProjectionDeps,
  getDlrV2Context,
  isLegacyDefectReportCreateBlocked,
  isV2DefectReport,
  normalizeDefectQuantities,
  StaleRecordError,
  updateDefectReport,
  type ProjectionActor,
} from "@/lib/services/pmb-defect-projection.service";
import {
  createPmbUpdateDeps,
  prepareNewPmbValues,
  updateManagementBoard,
} from "@/lib/services/pmb-update.service";
import { lockActiveBoardRow } from "@/lib/services/production-count-lock";
import {
  createSubmissionSchema,
  submissionFiltersSchema,
  updateSubmissionSchema,
  type CreateSubmissionInput,
  type SubmissionFiltersInput,
  type SubmissionQueryInput,
  type UpdateSubmissionInput,
} from "@/lib/validation/submission.schema";

function serializeValue(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export type SubmissionServiceDeps = {
  client: PrismaClient;
  databaseUrl: string | null | undefined;
  now: () => Date;
  retry?: LockRetryOptions;
};

export function createSubmissionServiceDeps(
  overrides: Partial<SubmissionServiceDeps> = {},
): SubmissionServiceDeps {
  return {
    client: overrides.client ?? db,
    databaseUrl: overrides.databaseUrl === undefined ? process.env.DATABASE_URL : overrides.databaseUrl,
    now: overrides.now ?? (() => new Date()),
    retry: overrides.retry,
  };
}

export type SubmissionListRow = {
  id: string;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  idempotencyKey: string | null;
  productionLineKey: string | null;
  productionDayKey: string | null;
  formId: string;
  formName: string;
  creator: { id: string; fullName: string; username: string };
  updater: { fullName: string };
};

export type SubmissionDetailSection = {
  title: string;
  fields: { label: string; value: string }[];
};

export type SubmissionDetail = {
  id: string;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  idempotencyKey: string | null;
  lineLabel: string | null;
  formId: string;
  formName: string;
  formVersionId: string;
  creator: { fullName: string; username: string };
  updater: { fullName: string };
  sections: SubmissionDetailSection[];
};

function buildSubmissionWhere(
  filters: SubmissionFiltersInput & { userId?: string },
): Prisma.FormSubmissionWhereInput {
  const where: Prisma.FormSubmissionWhereInput = {};

  if (filters.userId) {
    where.AND = [
      {
        OR: [
          { createdBy: filters.userId },
          { formVersion: { form: { name: { in: [...SHARED_ASSEMBLY_FORM_NAMES] } } } },
        ],
      },
    ];
  }

  if (filters.formId) {
    where.formVersion = { formId: filters.formId };
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.productionDayKey) {
    where.productionDayKey = filters.productionDayKey;
  }

  if (filters.lifecycleStatus) {
    where.lifecycleStatus = filters.lifecycleStatus;
  }

  if (filters.dateFrom || filters.dateTo) {
    where.createdAt = {
      ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
      ...(filters.dateTo
        ? {
            lte: new Date(
              filters.dateTo.getFullYear(),
              filters.dateTo.getMonth(),
              filters.dateTo.getDate(),
              23,
              59,
              59,
              999,
            ),
          }
        : {}),
    };
  }

  if (filters.search?.trim()) {
    const search = filters.search.trim();
    where.OR = [
      { formVersion: { form: { name: { contains: search } } } },
      { creator: { fullName: { contains: search } } },
      { creator: { username: { contains: search } } },
    ];
  }

  return where;
}

export async function getSubmissions(
  filters: SubmissionFiltersInput & { userId?: string },
): Promise<{ submissions: SubmissionListRow[]; total: number; page: number; pageSize: number }> {
  const params = submissionFiltersSchema.parse(filters);
  const where = buildSubmissionWhere({ ...params, userId: filters.userId });

  const [rows, total] = await Promise.all([
    db.formSubmission.findMany({
      where,
      orderBy: { [params.sortBy]: params.sortOrder },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        creator: { select: { id: true, fullName: true, username: true } },
        updater: { select: { fullName: true } },
        formVersion: {
          select: {
            formId: true,
            form: { select: { name: true } },
          },
        },
      },
    }),
    db.formSubmission.count({ where }),
  ]);

  return {
    submissions: rows.map((row) => ({
      id: row.id,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.createdBy,
      idempotencyKey: row.idempotencyKey,
      productionLineKey: row.productionLineKey,
      productionDayKey: row.productionDayKey,
      formId: row.formVersion.formId,
      formName: row.formVersion.form.name,
      creator: row.creator,
      updater: row.updater,
    })),
    total,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getSubmissionsForExport(
  filters: Omit<SubmissionFiltersInput, "page" | "pageSize"> & { userId?: string },
): Promise<SubmissionListRow[]> {
  const where = buildSubmissionWhere({
    ...submissionFiltersSchema.parse({ ...filters, page: 1, pageSize: 20 }),
    userId: filters.userId,
  });

  const rows = await db.formSubmission.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { id: true, fullName: true, username: true } },
      updater: { select: { fullName: true } },
      formVersion: {
        select: {
          formId: true,
          form: { select: { name: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: row.createdBy,
    idempotencyKey: row.idempotencyKey,
    productionLineKey: row.productionLineKey,
    productionDayKey: row.productionDayKey,
    formId: row.formVersion.formId,
    formName: row.formVersion.form.name,
    creator: row.creator,
    updater: row.updater,
  }));
}

export async function listPublishedFormOptions() {
  return db.form.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function listSubmissions(formId: string, query: SubmissionQueryInput) {
  return getSubmissions({ ...query, formId });
}

export async function getSubmissionById(submissionId: string, client: PrismaClient = db) {
  return client.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: {
        include: {
          form: true,
          sections: { orderBy: { order: "asc" } },
          fields: {
            orderBy: { order: "asc" },
            include: {
              options: { orderBy: { order: "asc" } },
              validationRules: true,
            },
          },
        },
      },
      creator: { select: { fullName: true, username: true } },
      updater: { select: { fullName: true } },
      values: true,
    },
  });
}

export async function getSubmissionDetail(
  submissionId: string,
  requestingUserId: string,
  requestingUserRole: UserRole,
): Promise<SubmissionDetail> {
  const submission = await getSubmissionById(submissionId);
  if (!submission) {
    throw new Error("Submission not found");
  }

  if (!canViewSubmission(submission, requestingUserId, requestingUserRole)) {
    throw new Error("You do not have permission to view this submission");
  }

  const valueMap = new Map(submission.values.map((v) => [v.fieldId, v.value]));
  const grouped = groupVersionIntoSections(submission.formVersion);

  const sections: SubmissionDetailSection[] = grouped.map((section) => ({
    title: section.title,
    fields: section.fields.map((field) => {
      const raw = field.id ? valueMap.get(field.id) : undefined;
      let display = raw?.trim() ? raw : "—";
      if (field.fieldType === FieldType.CHECKBOX && raw !== undefined) {
        display = raw === "true" ? "Yes" : raw === "false" ? "No" : "—";
      }
      return { label: field.label, value: display };
    }),
  }));

  return {
    id: submission.id,
    status: submission.status,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
    createdBy: submission.createdBy,
    idempotencyKey: submission.idempotencyKey,
    lineLabel: recordLineLabel({
      formName: submission.formVersion.form.name,
      productionLineKey: submission.productionLineKey,
      productionDayKey: submission.productionDayKey,
    }),
    formId: submission.formVersion.formId,
    formName: submission.formVersion.form.name,
    formVersionId: submission.formVersionId,
    creator: submission.creator,
    updater: submission.updater,
    sections,
  };
}

export async function updateSubmissionStatus(
  submissionId: string,
  status: SubmissionStatus,
  updatedById: string,
  requestingUserRole: UserRole,
) {
  if (requestingUserRole !== UserRole.ADMIN) {
    throw new Error("Only administrators can change submission status");
  }

  const submission = await db.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: {
        include: { form: true, fields: { select: { id: true, label: true } } },
      },
    },
  });
  if (!submission) throw new Error("Submission not found");

  if (isV2DefectReport(submission)) {
    await updateDefectReport(
      { submission, values: [], change: { mode: "status", status } },
      await resolveActor(updatedById, requestingUserRole),
    );
    return;
  }

  await db.formSubmission.update({
    where: { id: submissionId },
    data: {
      status,
      updatedBy: updatedById,
      updatedAt: new Date(),
    },
  });
}

export class DefectReportDeleteBlockedError extends Error {
  constructor() {
    super("Defect reports can't be deleted. Cancel the report to remove it from PMB totals.");
    this.name = "DefectReportDeleteBlockedError";
  }
}

export class DefectReportCreateBlockedError extends Error {
  constructor() {
    super(
      "The Defect Loss Report has been upgraded. Reload the page and use Report Defect on the Assembly page.",
    );
    this.name = "DefectReportCreateBlockedError";
  }
}

async function resolveActor(
  userId: string,
  role: UserRole,
  client: PrismaClient = db,
): Promise<ProjectionActor> {
  const user = await client.user.findUnique({ where: { id: userId }, select: { fullName: true } });
  return { id: userId, name: user?.fullName ?? "Unknown user", role };
}

const DEFECTIVE_QTY_SUFFIX = " — Defective Qty";

/** On report-owned boards, `{slot} — Defective Qty` is server-owned: client values are dropped. */
async function derivedDefectFieldIds(
  submission: {
    productionDayKey: string | null;
    formVersion: { form: { name: string }; fields: Array<{ id: string; label: string }> };
  },
  client: PrismaClient = db,
): Promise<Set<string>> {
  if (submission.formVersion.form.name !== MANAGEMENT_BOARD_FORM_NAME) return new Set();
  const context = await getDlrV2Context(client);
  if (!reportOwnsDefectCells(submission.productionDayKey, context?.cutoverDayKey ?? null)) {
    return new Set();
  }
  return new Set(
    submission.formVersion.fields
      .filter((f) => f.label.endsWith(DEFECTIVE_QTY_SUFFIX))
      .map((f) => f.id),
  );
}

export class PcrCreateBlockedError extends Error {
  constructor() {
    super(
      "Today's Production Control Record (Assembly) is created from the Assembly page after choosing a source line.",
    );
    this.name = "PcrCreateBlockedError";
  }
}

export class PmbCreateBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PmbCreateBlockedError";
  }
}

/**
 * Line for a new PMB: trimmed free-text Line No. becomes productionLineKey.
 * Empty names are rejected; format must match isValidLineKey.
 */
function resolveNewPmbLine(rawLine: string): string {
  const lineKey = normalizeLineKey(rawLine);
  if (lineKey === null) {
    throw new PmbCreateBlockedError("Line No. is required.");
  }
  if (!isValidLineKey(lineKey)) throw new PmbCreateBlockedError(INVALID_LINE_KEY_MESSAGE);
  return lineKey;
}

/** v1 (legacy) DLR create: strict whole-number quantities; row and overall Totals derived on the server. */
function prepareLegacyDefectReportValues(
  fields: Array<{ id: string; label: string }>,
  valueRows: Array<{ fieldId: string; value: string }>,
): Array<{ fieldId: string; value: string }> {
  const labelById = new Map(fields.map((f) => [f.id, f.label]));
  const idByLabel = new Map(fields.map((f) => [f.label, f.id]));
  const byLabel: Record<string, string> = {};
  for (const row of valueRows) {
    const label = labelById.get(row.fieldId);
    if (label !== undefined && !isDefectTotalLabel(label)) byLabel[label] = row.value;
  }
  const normalized = normalizeDefectQuantities(byLabel);
  Object.assign(normalized, recalculateDefectTotals(normalized));
  return Object.entries(normalized)
    .filter(([label]) => idByLabel.has(label))
    .map(([label, value]) => ({ fieldId: idByLabel.get(label)!, value }));
}

export async function createSubmission(
  input: CreateSubmissionInput,
  userId: string,
  userRole: UserRole = UserRole.STANDARD_USER,
  deps: SubmissionServiceDeps = createSubmissionServiceDeps(),
) {
  void userRole; // kept for API compatibility; Line No. is free-text for all roles
  const data = createSubmissionSchema.parse(input);
  const client = deps.client;

  const version = await client.formVersion.findUnique({
    where: { id: data.formVersionId },
    include: { fields: true, form: { select: { id: true, name: true } } },
  });

  if (!version || !version.publishedAt) {
    throw new Error("Form version is not published");
  }

  const formName = version.form.name;
  if (
    formName === DEFECT_LOSS_REPORT_FORM_NAME &&
    isLegacyDefectReportCreateBlocked(version.fields, await getDlrV2Context(client))
  ) {
    throw new DefectReportCreateBlockedError();
  }
  if (formName === PCR_ASSEMBLY_FORM_NAME) throw new PcrCreateBlockedError();

  const fieldMap = new Map(version.fields.map((f) => [f.id, f]));

  for (const field of version.fields) {
    if (!field.isRequired) continue;
    const submitted = data.values.find((v) => v.fieldId === field.id);
    const val = submitted?.value;
    const isEmpty =
      val === null ||
      val === undefined ||
      val === "" ||
      (field.fieldType === FieldType.CHECKBOX && val === false);
    if (isEmpty) {
      throw new Error(`Field "${field.label}" is required`);
    }
  }

  let valueRows = data.values
    .filter((v) => fieldMap.has(v.fieldId))
    .map((v) => ({
      fieldId: v.fieldId,
      value: serializeValue(v.value),
    }));

  if (formName === MANAGEMENT_BOARD_FORM_NAME) {
    const fieldOf = (label: string) => version.fields.find((f) => f.label === label);
    const valueOf = (label: string) => {
      const field = fieldOf(label);
      return field ? valueRows.find((v) => v.fieldId === field.id)?.value ?? "" : "";
    };
    const dayKey = getProductionDayKey(deps.now());
    const rawDate = valueOf(PMB_LABELS.date).trim();
    if (rawDate !== "" && rawDate.slice(0, 10) !== dayKey) {
      throw new PmbCreateBlockedError(
        `A new Production Management Board can only be created for the current production day (${dayKey}).`,
      );
    }
    const lineKey = resolveNewPmbLine(valueOf(PMB_LABELS.lineNo));
    const derived = await derivedDefectFieldIds(
      { productionDayKey: dayKey, formVersion: { form: { name: formName }, fields: version.fields } },
      client,
    );
    const identity = new Map<string, string>();
    const dateField = fieldOf(PMB_LABELS.date);
    const lineField = fieldOf(PMB_LABELS.lineNo);
    if (dateField) identity.set(dateField.id, dayKey);
    if (lineField) identity.set(lineField.id, lineKey);
    const values = prepareNewPmbValues({
      fields: version.fields,
      values: [
        ...valueRows.filter((v) => !identity.has(v.fieldId)),
        ...[...identity].map(([fieldId, value]) => ({ fieldId, value })),
      ],
      derivedDefects: derived.size > 0,
      productionDayKey: dayKey,
      now: deps.now(),
    });

    const result = await createManagementBoardGuarded(
      { formId: version.form.id, formVersionId: version.id, values, dayKey, lineKey },
      userId,
      client,
      { databaseUrl: deps.databaseUrl, retry: deps.retry },
    );
    if (result.status === "exists") {
      throw new SharedRecordExistsError(
        result.submissionId,
        "A Production Management Board already exists for this production day and line. Open it from the Assembly page or Records.",
      );
    }
    return client.formSubmission.findUniqueOrThrow({
      where: { id: result.submissionId },
      include: { values: true },
    });
  }

  if (formName === DEFECT_LOSS_REPORT_FORM_NAME) {
    valueRows = prepareLegacyDefectReportValues(version.fields, valueRows);
  }

  return client.formSubmission.create({
    data: {
      formVersionId: data.formVersionId,
      status: SubmissionStatus.PENDING,
      createdBy: userId,
      updatedBy: userId,
      values: {
        create: valueRows,
      },
    },
    include: {
      values: true,
    },
  });
}

/**
 * The only PCR create path: one PCR for the current production day across users.
 * The Production Date must be today's, and the source line one of today's
 * available lines. Returns "exists" (never an error) when another user created it first.
 */
export async function createSharedPcrSubmission(
  input: CreateSubmissionInput,
  userId: string,
  sourceLineKey: string | null | undefined,
  now: Date = new Date(),
) {
  const data = createSubmissionSchema.parse(input);
  const version = await db.formVersion.findUnique({
    where: { id: data.formVersionId },
    include: { fields: true, form: { select: { id: true, name: true } } },
  });
  if (!version || !version.publishedAt || version.form.name !== PCR_ASSEMBLY_FORM_NAME) {
    throw new Error("Form version is not published");
  }

  const pcrMetadataLabels = new Set(
    Object.values(PCR_STORED_METADATA).filter((label): label is string => Boolean(label)),
  );
  for (const field of version.fields) {
    if (!field.isRequired || pcrMetadataLabels.has(field.label)) continue;
    const val = data.values.find((v) => v.fieldId === field.id)?.value;
    const isEmpty =
      val === null ||
      val === undefined ||
      val === "" ||
      (field.fieldType === FieldType.CHECKBOX && val === false);
    if (isEmpty) throw new Error(`Field "${field.label}" is required`);
  }

  const fieldIds = new Set(version.fields.map((f) => f.id));
  const valueRows = preparePcrValues({
    fields: version.fields,
    submitted: data.values
      .filter((v) => fieldIds.has(v.fieldId))
      .map((v) => ({ fieldId: v.fieldId, value: serializeValue(v.value) })),
  });
  const dateField = version.fields.find(
    (f) => f.label === PCR_ASSEMBLY_FIELD_LABELS.productionDate,
  );
  const rawDate = dateField ? valueRows.find((v) => v.fieldId === dateField.id)?.value ?? "" : "";
  const dayKey = resolvePcrCreateDay(rawDate, getProductionDayKey(now));
  if (dateField) {
    const dateRow = valueRows.find((v) => v.fieldId === dateField.id);
    if (dateRow) dateRow.value = dayKey;
    else valueRows.push({ fieldId: dateField.id, value: dayKey });
  }
  const lineKey = resolvePcrSourceLine(sourceLineKey);
  const metadata = await loadSharedAssemblyMetadata({
    productionDayKey: dayKey,
    lineKey,
  });
  const metadataError = missingRequiredMetadataMessage(
    metadata,
    storedMetadataEntries(
      PCR_STORED_METADATA,
      new Set(version.fields.filter((field) => field.isRequired).map((field) => field.label)),
    ),
  );
  if (metadataError) throw new Error(metadataError);
  for (const [key, label] of Object.entries(PCR_STORED_METADATA) as Array<[keyof AssemblyMetadata, string]>) {
    if (!label) continue;
    const field = version.fields.find((item) => item.label === label);
    if (!field) continue;
    const value = metadata.applied[key] ?? "";
    const row = valueRows.find((item) => item.fieldId === field.id);
    if (row) row.value = value;
    else valueRows.push({ fieldId: field.id, value });
  }

  return createPcrGuarded(
    {
      formId: version.form.id,
      formVersionId: version.id,
      values: valueRows,
      dayKey,
      sourceLineKey: lineKey,
    },
    userId,
  );
}

export async function deleteSubmission(submissionId: string, client: PrismaClient = db) {
  const submission = await client.formSubmission.findUnique({
    where: { id: submissionId },
    include: { formVersion: { select: { form: { select: { name: true } } } } },
  });
  if (!submission) throw new Error("Submission not found");

  if (isV2DefectReport(submission)) {
    throw new DefectReportDeleteBlockedError();
  }

  await client.formSubmission.delete({ where: { id: submissionId } });
}

/**
 * Save a record. Edit permission and the written status are re-checked from the
 * row as stored under its lock; only admins change status through a save, and
 * only from the status they loaded (`baseStatus`). Returns the saved record and
 * the status before the save (as read under the lock).
 */
export async function updateSubmission(
  submissionId: string,
  input: UpdateSubmissionInput,
  userId: string,
  userRole: UserRole = UserRole.ADMIN,
  deps: SubmissionServiceDeps = createSubmissionServiceDeps(),
) {
  const data = updateSubmissionSchema.parse(input);
  const client = deps.client;

  const submission = await client.formSubmission.findUnique({
    where: { id: submissionId },
    include: {
      formVersion: { include: { fields: true, form: true } },
    },
  });

  if (!submission) throw new Error("Submission not found");

  if (!canEditSubmission(submission, userId, userRole)) {
    throw new Error(EDIT_FORBIDDEN_MESSAGE);
  }

  const formName = submission.formVersion.form.name;
  const baseStatus = data.baseStatus ?? submission.status;
  const saved = async (previousStatus: SubmissionStatus, submissionAuditWritten = false) => {
    const row = await getSubmissionById(submissionId, client);
    if (!row) throw new Error("Submission not found");
    return { ...row, previousStatus, submissionAuditWritten };
  };

  if (formName === MANAGEMENT_BOARD_FORM_NAME) {
    for (const field of submission.formVersion.fields) {
      if (!field.isRequired) continue;
      const submitted = data.values.find((v) => v.fieldId === field.id);
      if (submitted && serializeValue(submitted.value).trim() === "") {
        throw new Error(`Field "${field.label}" is required`);
      }
    }
    const derived = await derivedDefectFieldIds(submission, client);
    const result = await updateManagementBoard(
      {
        submissionId,
        fields: submission.formVersion.fields,
        incoming: data.values.map((v) => ({ fieldId: v.fieldId, value: serializeValue(v.value) })),
        base: data.baseValues,
        status: data.status,
        baseStatus,
        derivedDefects: derived.size > 0,
        actorId: userId,
        actorRole: userRole,
      },
      createPmbUpdateDeps(client, { databaseUrl: deps.databaseUrl, now: deps.now, retry: deps.retry }),
    );
    return saved(result.previousStatus);
  }

  const isDefectReport = isV2DefectReport(submission);
  const isLegacyDefectReport = formName === DEFECT_LOSS_REPORT_FORM_NAME && !isDefectReport;
  const dropped = isDefectReport ? new Set<string>() : await derivedDefectFieldIds(submission, client);
  if (formName === PCR_ASSEMBLY_FORM_NAME) {
    for (const field of submission.formVersion.fields) {
      if (field.label === PCR_ASSEMBLY_FIELD_LABELS.productionDate) dropped.add(field.id);
    }
  }
  if (isLegacyDefectReport) {
    for (const field of submission.formVersion.fields) {
      if (isDefectTotalLabel(field.label)) dropped.add(field.id);
    }
  }

  const fieldMap = new Map(
    submission.formVersion.fields
      .filter((f) => !dropped.has(f.id))
      .map((f) => [f.id, f]),
  );

  for (const field of submission.formVersion.fields) {
    if (!field.isRequired || dropped.has(field.id)) continue;
    if (isDefectReport && (DLR_CAPTURED_FIELD_LABELS.includes(field.label) || DLR_METADATA_LABELS.has(field.label))) {
      continue;
    }
    if (formName === PCR_ASSEMBLY_FORM_NAME && PCR_METADATA_LABELS.has(field.label)) continue;
    const submitted = data.values.find((v) => v.fieldId === field.id);
    const val = submitted?.value;
    const isEmpty =
      val === null ||
      val === undefined ||
      val === "" ||
      (field.fieldType === FieldType.CHECKBOX && val === false);
    if (isEmpty) {
      throw new Error(`Field "${field.label}" is required`);
    }
  }

  if (isDefectReport) {
    const result = await updateDefectReport(
      {
        submission,
        values: data.values.map((v) => ({ fieldId: v.fieldId, value: serializeValue(v.value) })),
        change: { mode: "edit", status: data.status, baseStatus },
        expectedUpdatedAt: data.expectedUpdatedAt,
        destinationSlot: data.destinationSlot,
      },
      await resolveActor(userId, userRole, client),
      createProjectionDeps({
        client,
        databaseUrl: deps.databaseUrl,
        now: deps.now,
        retry: deps.retry,
      }),
    );
    return saved(
      result.previousStatus ?? submission.status,
      result.submissionAuditWritten === true,
    );
  }

  const submitted = data.values
    .filter((v) => fieldMap.has(v.fieldId))
    .map((v) => ({ fieldId: v.fieldId, value: serializeValue(v.value) }));
  const labelById = new Map(submission.formVersion.fields.map((f) => [f.id, f.label]));
  const idByLabel = new Map(submission.formVersion.fields.map((f) => [f.label, f.id]));

  const previousStatus = await withLockRetry(
    () =>
      client.$transaction(async (tx) => {
        await lockActiveBoardRow(tx, submissionId, deps.databaseUrl);

        const current = await tx.formSubmission.findUnique({
          where: { id: submissionId },
          select: {
            updatedAt: true,
            status: true,
            createdBy: true,
            values: { select: { fieldId: true, value: true } },
          },
        });
        if (!current) throw new Error("Submission not found");
        const stored = new Map(current.values.map((v) => [v.fieldId, v.value ?? ""]));

        let writes = submitted;
        if (formName === PCR_ASSEMBLY_FORM_NAME) {
          writes = preparePcrValues({ fields: submission.formVersion.fields, submitted, stored });
          const storedByLabel: Record<string, string> = {};
          for (const [fieldId, value] of stored) {
            const label = labelById.get(fieldId);
            if (label) storedByLabel[label] = value;
          }
          const metadata = await loadSharedAssemblyMetadata({
            productionDayKey: submission.productionDayKey,
            lineKey: submission.productionLineKey,
            existing: {
              partName: storedByLabel[PCR_ASSEMBLY_FIELD_LABELS.partName] ?? "",
              partNo: storedByLabel[PCR_ASSEMBLY_FIELD_LABELS.partNumber] ?? "",
            },
          });
          const metadataError = missingRequiredMetadataMessage(
            metadata,
            storedMetadataEntries(
              PCR_STORED_METADATA,
              new Set(
                submission.formVersion.fields
                  .filter((field) => field.isRequired)
                  .map((field) => field.label),
              ),
            ),
          );
          if (metadataError) throw new Error(metadataError);
          const overlaid = new Map(writes.map((row) => [row.fieldId, row.value]));
          for (const [key, label] of Object.entries(PCR_STORED_METADATA) as Array<
            [keyof AssemblyMetadata, string]
          >) {
            if (!label) continue;
            const fieldId = idByLabel.get(label);
            if (!fieldId) continue;
            overlaid.set(fieldId, metadata.applied[key] ?? "");
          }
          writes = [...overlaid.entries()].map(([fieldId, value]) => ({ fieldId, value }));
        }
        if (isLegacyDefectReport) {
          const storedByLabel: Record<string, string> = {};
          for (const [fieldId, value] of stored) {
            const label = labelById.get(fieldId);
            if (label !== undefined) storedByLabel[label] = value;
          }
          const editedByLabel: Record<string, string> = {};
          for (const w of submitted) editedByLabel[labelById.get(w.fieldId)!] = w.value;
          const edited = normalizeDefectQuantities(editedByLabel);
          const totals = recalculateDefectTotals({ ...storedByLabel, ...edited });
          writes = Object.entries({ ...edited, ...totals })
            .filter(([label]) => idByLabel.has(label))
            .map(([label, value]) => ({ fieldId: idByLabel.get(label)!, value }));
        }

        const unchangedValues = writes.every((w) => (stored.get(w.fieldId) ?? "") === w.value);
        const requestedUnchanged = userRole !== UserRole.ADMIN || data.status === baseStatus;
        if (data.expectedUpdatedAt) {
          const expectedMs = new Date(data.expectedUpdatedAt).getTime();
          if (Number.isNaN(expectedMs) || current.updatedAt.getTime() !== expectedMs) {
            const identicalRetry =
              unchangedValues && (requestedUnchanged || current.status === data.status);
            if (identicalRetry) return current.status;
            throw new StaleRecordError(
              "This record was updated by someone else. Refresh the page and try again.",
            );
          }
        }

        if (
          !canEditSubmission(
            { createdBy: current.createdBy, status: current.status, formName },
            userId,
            userRole,
          )
        ) {
          throw new Error(EDIT_FORBIDDEN_MESSAGE);
        }
        const nextStatus = resolveSaveStatus({
          role: userRole,
          requested: data.status,
          base: baseStatus,
          current: current.status,
        });

        const now = deps.now();
        await tx.formSubmission.update({
          where: { id: submissionId },
          data: { status: nextStatus, updatedBy: userId, updatedAt: now },
        });
        for (const w of writes) {
          await tx.submissionValue.upsert({
            where: { submissionId_fieldId: { submissionId, fieldId: w.fieldId } },
            create: { submissionId, fieldId: w.fieldId, value: w.value },
            update: { value: w.value, updatedAt: now },
          });
        }
        return current.status;
      }, lockedTransactionOptions(deps.databaseUrl)),
    deps.retry,
  );

  return saved(previousStatus);
}

export function parseSubmissionValue(
  fieldType: FieldType,
  raw: string,
): string | number | boolean | null {
  if (raw === "" || raw === null || raw === undefined) return null;

  switch (fieldType) {
    case FieldType.NUMBER:
      return Number(raw);
    case FieldType.CHECKBOX:
      return raw === "true";
    default:
      return raw;
  }
}

export function submissionsToCsv(rows: SubmissionListRow[]): string {
  const header = [
    "Record ID",
    "Form Name",
    "Line",
    "Status",
    "Submitted By",
    "Date Submitted",
    "Last Updated",
  ];
  const lines = rows.map((row) =>
    [
      row.id,
      `"${row.formName.replace(/"/g, '""')}"`,
      `"${(recordLineLabel(row) ?? "").replace(/"/g, '""')}"`,
      row.status,
      `"${row.creator.fullName.replace(/"/g, '""')}"`,
      row.createdAt.toISOString(),
      row.updatedAt.toISOString(),
    ].join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
