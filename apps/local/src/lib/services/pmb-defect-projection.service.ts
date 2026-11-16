import {
  FormStatus,
  Prisma,
  SubmissionStatus,
  UserRole,
  type PrismaClient,
} from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import {
  DEFECT_QUANTITY_MESSAGE,
  fgTotalFromValues,
  formatDefectCellValue,
  formatLineLabel,
  getCutoverDayKey,
  ipTotalFromValues,
  isDefectQuantityLabel,
  isDefectTotalLabel,
  isDerivedBoardDay,
  isEligibleDefectEvent,
  isProductionSlot,
  normalizeLineKey,
  parseDefectQuantity,
  recalculateDefectTotals,
  selectCanonicalBoardsByLine,
  selectDlrV2Anchor,
  shiftForSlot,
  sumEligibleDefectTotals,
  type DefectEventCandidate,
} from "@/lib/assembly/shared-records";
import { ownedHourQuantity, sumCategoryQuantities } from "@/lib/assembly/category-defect-report";
import { reportOwnsDefectCells } from "@/lib/assembly/manual-defect-entry";
import {
  DLR_STORED_METADATA,
  metadataFromBoardValues,
  missingRequiredMetadataMessage,
  resolveAssemblyMetadata,
  storedMetadataEntries,
  type AssemblyMetadata,
} from "@/lib/assembly/pmb-metadata";
import { AuditAction } from "@/lib/constants/audit-actions";
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DLR_CAPTURED_FIELD_LABELS,
  DLR_V2_FIELD_LABELS,
  DLR_V2_MARKER_FIELD,
  HEADER_FIELD_LABELS as DLR_LABELS,
  dlrIdempotencyKey,
} from "@/lib/constants/defect-loss-report";
import {
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import { db } from "@/lib/db";
import {
  ensureActiveManagementBoardWith,
  findCanonicalManagementBoard,
  type ActiveManagementBoard,
  type EnsureActiveBoardOptions,
} from "@/lib/services/active-management-board.service";
import {
  lockedTransactionOptions,
  withLockRetry,
  type LockRetryOptions,
} from "@/lib/services/assembly-record-lock";
import type { DefectReportCapture } from "@/lib/services/defect-report-capture";
import { lockActiveBoardRow } from "@/lib/services/production-count-lock";
import {
  EDIT_FORBIDDEN_MESSAGE,
  canEditSubmission,
  resolveSaveStatus,
} from "@/lib/submission-access";

type TxClient = Prisma.TransactionClient;

export type ProjectionActor = { id: string; name: string; role: string };

export type ProjectionDeps = {
  client: PrismaClient;
  databaseUrl: string | null | undefined;
  now: () => Date;
  lockBoard: typeof lockActiveBoardRow;
  ensureBoard: (userId: string, options: EnsureActiveBoardOptions) => Promise<ActiveManagementBoard>;
  findBoard: (dayKey: string, lineKey: string | null) => Promise<ActiveManagementBoard | null>;
  retry?: LockRetryOptions;
};

export function createProjectionDeps(overrides: Partial<ProjectionDeps> = {}): ProjectionDeps {
  const client = overrides.client ?? db;
  const databaseUrl =
    overrides.databaseUrl === undefined ? process.env.DATABASE_URL : overrides.databaseUrl;
  return {
    client,
    databaseUrl,
    now: overrides.now ?? (() => new Date()),
    lockBoard: overrides.lockBoard ?? lockActiveBoardRow,
    ensureBoard:
      overrides.ensureBoard ??
      ((userId, options) =>
        ensureActiveManagementBoardWith(client, userId, options, { databaseUrl })),
    findBoard:
      overrides.findBoard ?? ((dayKey, lineKey) => findCanonicalManagementBoard(dayKey, lineKey, client)),
    retry: overrides.retry,
  };
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class DefectReportUnavailableError extends Error {
  constructor(message = "DLR v2 form not installed. Report Defect is unavailable.") {
    super(message);
    this.name = "DefectReportUnavailableError";
  }
}

export class DefectReportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DefectReportValidationError";
  }
}

export class DefectReportForbiddenError extends Error {
  constructor(message = "This defect report was started by another user.") {
    super(message);
    this.name = "DefectReportForbiddenError";
  }
}

export const ZERO_QUANTITY_EDIT_MESSAGE =
  "Every defect quantity would be zero. Use Cancel to withdraw this report instead.";

export const INVALID_DESTINATION_SLOT_MESSAGE = "Choose a production slot from the shift schedule.";

export const SLOT_MOVE_UNAVAILABLE_MESSAGE =
  "This defect report cannot be moved because the Production Management Board hourly totals are not available.";

export const STALE_RECORD_MESSAGE =
  "This record was updated elsewhere. Refresh the page and try again.";

export class StaleRecordError extends Error {
  constructor(message = STALE_RECORD_MESSAGE) {
    super(message);
    this.name = "StaleRecordError";
  }
}

// ---------------------------------------------------------------------------
// Form context and cutover
// ---------------------------------------------------------------------------

export const DLR_V2_CONFIGURATION_ERROR =
  "The latest published Defect Loss Report version is missing the v2 fields (Reported At, PMB Slot). Report Defect is disabled until an administrator republishes a version with these fields.";

export type DlrV2Context = {
  formId: string;
  /** Latest published version; only usable for new events when `configurationError` is null. */
  versionId: string;
  fields: Array<{ id: string; label: string; isRequired: boolean }>;
  /** When the first v2 version was published: anchors the cutover. */
  publishedAt: Date;
  cutoverDayKey: string;
  /** Set when the latest published version lacks the v2 fields. Derived boards stay derived. */
  configurationError: string | null;
};

const REQUIRED_V2_LABELS: readonly string[] = Object.values(DLR_V2_FIELD_LABELS);

function hasV2Fields(fields: Array<{ label: string }>): boolean {
  return REQUIRED_V2_LABELS.every((label) => fields.some((f) => f.label === label));
}

/**
 * Null until any published DLR version carries the v2 marker. Once one does, v2
 * stays active: the cutover is anchored to the first such version, and a later
 * version without the v2 fields only disables new events (`configurationError`).
 */
export async function getDlrV2Context(
  client: PrismaClient | TxClient = db,
): Promise<DlrV2Context | null> {
  const form = await client.form.findFirst({
    where: { name: DEFECT_LOSS_REPORT_FORM_NAME, status: FormStatus.PUBLISHED },
    select: {
      id: true,
      versions: {
        where: { publishedAt: { not: null } },
        orderBy: { versionNumber: "desc" },
        select: {
          id: true,
          versionNumber: true,
          publishedAt: true,
          fields: { select: { id: true, label: true, isRequired: true } },
        },
      },
    },
  });
  if (!form) return null;
  const anchor = selectDlrV2Anchor(form.versions);
  if (!anchor) return null;
  const { firstV2, latest } = anchor;
  return {
    formId: form.id,
    versionId: latest.id,
    fields: latest.fields,
    publishedAt: firstV2.publishedAt,
    cutoverDayKey: getCutoverDayKey(firstV2.publishedAt),
    configurationError: hasV2Fields(latest.fields) ? null : DLR_V2_CONFIGURATION_ERROR,
  };
}

/**
 * Generic DLR creates (the legacy v1 form) are blocked once any v2 version is
 * published, including a stale page that still submits a v1 form version.
 */
export function isLegacyDefectReportCreateBlocked(
  submittedVersionFields: Array<{ label: string }>,
  context: DlrV2Context | null,
): boolean {
  return context !== null || submittedVersionFields.some((f) => f.label === DLR_V2_MARKER_FIELD);
}

export function isDerivedBoard(
  board: Pick<ActiveManagementBoard, "storedProductionDayKey"> | null | undefined,
  context: Pick<DlrV2Context, "cutoverDayKey"> | null,
): boolean {
  if (!board || !context) return false;
  return isDerivedBoardDay(board.storedProductionDayKey ?? null, context.cutoverDayKey);
}

/** Boards whose Defective Qty is projected from defect reports and cannot be typed. */
export function isReportOwnedBoard(
  board: Pick<ActiveManagementBoard, "storedProductionDayKey"> | null | undefined,
  context: Pick<DlrV2Context, "cutoverDayKey"> | null,
): boolean {
  if (!board || !context) return false;
  return reportOwnsDefectCells(board.storedProductionDayKey ?? null, context.cutoverDayKey);
}

const ALL_SLOTS: readonly string[] = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS];

// ---------------------------------------------------------------------------
// Recalculation (inside the board-row lock)
// ---------------------------------------------------------------------------

const eventSelect = {
  id: true,
  idempotencyKey: true,
  productionDayKey: true,
  productionLineKey: true,
  status: true,
  values: { select: { value: true, field: { select: { label: true } } } },
} as const;

async function loadEventsForDay(
  client: PrismaClient | TxClient,
  dlrFormId: string,
  dayKey: string,
  slotLabel?: string,
): Promise<DefectEventCandidate[]> {
  return client.formSubmission.findMany({
    where: {
      formVersion: { formId: dlrFormId },
      idempotencyKey: { not: null },
      productionDayKey: dayKey,
      status: { not: SubmissionStatus.CANCELLED },
      ...(slotLabel
        ? { values: { some: { field: { label: DLR_V2_FIELD_LABELS.pmbSlot }, value: slotLabel } } }
        : {}),
    },
    select: eventSelect,
  });
}

/** Slots on this day and line that have at least one eligible Defect Loss Report. */
export async function dlrOwnedSlotLabels(
  client: PrismaClient | TxClient,
  dlrFormId: string,
  dayKey: string,
  lineKey: string | null,
): Promise<Set<string>> {
  const events = await loadEventsForDay(client, dlrFormId, dayKey);
  const owned = new Set<string>();
  for (const slotLabel of ALL_SLOTS) {
    if (events.some((event) => isEligibleDefectEvent(event, { dayKey, lineKey, slotLabel }))) {
      owned.add(slotLabel);
    }
  }
  return owned;
}

async function categoryQuantityTotal(
  tx: TxClient,
  target: { dayKey: string; lineKey: string | null; slotLabel: string },
): Promise<number> {
  const reports = await tx.categoryDefectReport.findMany({
    where: {
      productionDayKey: target.dayKey,
      productionLineKey: target.lineKey,
      slotLabel: target.slotLabel,
      status: { not: SubmissionStatus.CANCELLED },
    },
    select: { quantities: { select: { quantity: true } } },
  });
  return reports.reduce((sum, report) => sum + sumCategoryQuantities(report.quantities), 0);
}

export type SlotRecalculation = {
  slotLabel: string;
  previous: string;
  next: string;
  changed: boolean;
};

/** Full recalculation of one slot from committed + in-transaction events. Writes and audits only on change. */
export async function recalculateSlotInTx(
  tx: TxClient,
  params: {
    board: Pick<ActiveManagementBoard, "id" | "formVersionId">;
    dayKey: string;
    lineKey: string | null;
    slotLabel: string;
    dlrFormId: string;
    actor: ProjectionActor;
    reason: string;
    sourceSubmissionId?: string;
    now: Date;
    /** Slot correction: audit this slot even when the cell text is unchanged. */
    correction?: { alwaysAudit: true; originalSlot: string; destinationSlot: string };
  },
): Promise<SlotRecalculation> {
  const label = getSlotFieldLabel(params.slotLabel, "Defective Qty");
  const field = await tx.formField.findFirst({
    where: { formVersionId: params.board.formVersionId, label },
    select: { id: true },
  });
  if (!field) {
    return { slotLabel: params.slotLabel, previous: "", next: "", changed: false };
  }

  const target = {
    dayKey: params.dayKey,
    lineKey: params.lineKey,
    slotLabel: params.slotLabel,
  };
  const events = await loadEventsForDay(tx, params.dlrFormId, params.dayKey, params.slotLabel);
  const dlrOwned = events.some((event) => isEligibleDefectEvent(event, target));
  const dlrTotal = sumEligibleDefectTotals(events, target);
  const categoryTotal = dlrOwned ? 0 : await categoryQuantityTotal(tx, target);
  const next = formatDefectCellValue(ownedHourQuantity({ dlrOwned, dlrTotal, categoryTotal }));

  const current = await tx.submissionValue.findUnique({
    where: { submissionId_fieldId: { submissionId: params.board.id, fieldId: field.id } },
    select: { value: true },
  });
  const previous = current?.value ?? "";
  const changed = previous !== next;
  if (!changed && !params.correction?.alwaysAudit) {
    return { slotLabel: params.slotLabel, previous, next, changed: false };
  }

  if (changed) {
    await tx.submissionValue.upsert({
      where: { submissionId_fieldId: { submissionId: params.board.id, fieldId: field.id } },
      create: { submissionId: params.board.id, fieldId: field.id, value: next },
      update: { value: next, updatedAt: params.now },
    });
  }
  await tx.auditLog.create({
    data: {
      action: AuditAction.PMB_DEFECT_RECALCULATED,
      entityType: "FormSubmission",
      entityId: params.board.id,
      entityName: MANAGEMENT_BOARD_FORM_NAME,
      actorId: params.actor.id,
      actorName: params.actor.name,
      actorRole: params.actor.role,
      details: {
        slotLabel: params.slotLabel,
        productionDayKey: params.dayKey,
        productionLineKey: params.lineKey,
        previous,
        next,
        reason: params.reason,
        ...(params.sourceSubmissionId ? { defectReportId: params.sourceSubmissionId } : {}),
        ...(params.correction
          ? {
              originalSlot: params.correction.originalSlot,
              destinationSlot: params.correction.destinationSlot,
            }
          : {}),
      },
    },
  });
  return { slotLabel: params.slotLabel, previous, next, changed };
}

// ---------------------------------------------------------------------------
// Board resolution for a captured day and line
// ---------------------------------------------------------------------------

async function resolveTargetBoard(
  deps: ProjectionDeps,
  actorId: string,
  dayKey: string,
  lineKey: string | null,
): Promise<ActiveManagementBoard | null> {
  const now = deps.now();
  if (dayKey === getProductionDayKey(now)) {
    return deps.ensureBoard(actorId, { lineCode: lineKey, referenceDate: now });
  }
  return deps.findBoard(dayKey, lineKey);
}

export type ProjectionOutcome =
  | "applied"
  | "unchanged"
  | "legacy"
  | "no-board"
  | "not-projected";

function isP2002(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

// ---------------------------------------------------------------------------
// Create (idempotent)
// ---------------------------------------------------------------------------

function requireDefectQuantity(raw: unknown): string {
  const parsed = parseDefectQuantity(raw);
  if (!parsed.ok) throw new DefectReportValidationError(DEFECT_QUANTITY_MESSAGE);
  return parsed.value;
}

/**
 * Every submitted Defect Quantity (create and edit) is parsed strictly and
 * normalized ("007" → "7"); other labels pass through.
 */
export function normalizeDefectQuantities(valuesByLabel: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [label, raw] of Object.entries(valuesByLabel)) {
    out[label] = isDefectQuantityLabel(label) ? requireDefectQuantity(raw) : raw;
  }
  return out;
}

const DLR_METADATA_LABELS = new Set(
  Object.values(DLR_STORED_METADATA).filter((label): label is string => Boolean(label)),
);

async function readBoardMetadata(
  tx: TxClient,
  boardId: string | undefined,
): Promise<AssemblyMetadata | null> {
  if (!boardId) return null;
  const row = await tx.formSubmission.findUnique({
    where: { id: boardId },
    select: { values: { select: { value: true, field: { select: { label: true } } } } },
  });
  if (!row) return null;
  return metadataFromBoardValues(
    row.values.map((item) => ({ label: item.field.label, value: item.value })),
  );
}

function requireSomeDefect(valuesByLabel: Record<string, string>, message: string): void {
  if (fgTotalFromValues(valuesByLabel) <= 0 && ipTotalFromValues(valuesByLabel) <= 0) {
    throw new DefectReportValidationError(message);
  }
}

export type SubmitDefectReportResult = {
  status: "created" | "exists";
  submissionId: string;
  productionDayKey: string;
  slotLabel: string;
  lineKey: string | null;
  projection: ProjectionOutcome;
};

async function existingByKey(
  client: PrismaClient | TxClient,
  idempotencyKey: string,
  actorId: string,
) {
  const existing = await client.formSubmission.findUnique({
    where: { idempotencyKey },
    select: { id: true, createdBy: true, productionDayKey: true, productionLineKey: true },
  });
  if (existing && existing.createdBy !== actorId) throw new DefectReportForbiddenError();
  return existing;
}

/**
 * Create one DLR event for a verified capture and project it onto the PMB slot
 * in the same transaction. A repeated reportId returns the existing record.
 */
export async function submitDefectReport(
  input: { capture: DefectReportCapture; valuesByLabel: Record<string, string> },
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<SubmitDefectReportResult> {
  const context = await getDlrV2Context(deps.client);
  if (!context) throw new DefectReportUnavailableError();
  if (context.configurationError) throw new DefectReportUnavailableError(context.configurationError);

  const { capture } = input;
  const idempotencyKey = dlrIdempotencyKey(capture.reportId);
  const lineKey = normalizeLineKey(capture.lineKey);
  const base = {
    productionDayKey: capture.productionDayKey,
    slotLabel: capture.slotLabel,
    lineKey,
  };

  const early = await existingByKey(deps.client, idempotencyKey, actor.id);
  if (early) {
    return { ...base, status: "exists", submissionId: early.id, projection: "not-projected" };
  }

  const fieldIdByLabel = new Map(context.fields.map((f) => [f.label, f.id]));
  const submitted: Record<string, string> = {};
  for (const [label, value] of Object.entries(input.valuesByLabel)) {
    if (DLR_CAPTURED_FIELD_LABELS.includes(label) || DLR_METADATA_LABELS.has(label) || isDefectTotalLabel(label)) {
      continue;
    }
    if (fieldIdByLabel.has(label)) submitted[label] = isDefectQuantityLabel(label) ? value : (value ?? "");
  }
  const values = normalizeDefectQuantities(submitted);
  requireSomeDefect(values, "Enter at least one FG or IP defect quantity greater than 0.");
  values[DLR_V2_FIELD_LABELS.reportedAt] = capture.reportedAt;
  values[DLR_V2_FIELD_LABELS.pmbSlot] = capture.slotLabel;
  values[DLR_LABELS.productionDate] = capture.productionDayKey;
  values[DLR_LABELS.shift] = capture.shift;
  if (!values[DLR_LABELS.datePrepared]?.trim()) {
    values[DLR_LABELS.datePrepared] = capture.productionDayKey;
  }
  for (const field of context.fields) {
    if (DLR_METADATA_LABELS.has(field.label)) continue;
    if (field.isRequired && !values[field.label]) {
      throw new DefectReportValidationError(`Field "${field.label}" is required`);
    }
  }
  Object.assign(values, recalculateDefectTotals(values));

  const valueCreates = Object.entries(values)
    .filter(([label]) => fieldIdByLabel.has(label))
    .map(([label, value]) => ({ fieldId: fieldIdByLabel.get(label)!, value }));

  const exists = async (): Promise<SubmitDefectReportResult> => {
    const row = await existingByKey(deps.client, idempotencyKey, actor.id);
    if (!row) throw new Error("Defect report could not be saved. Please try again.");
    return { ...base, status: "exists", submissionId: row.id, projection: "not-projected" };
  };

  try {
    return await withLockRetry(async () => {
      const board = await resolveTargetBoard(deps, actor.id, capture.productionDayKey, lineKey);
      const reportOwned = reportOwnsDefectCells(capture.productionDayKey, context.cutoverDayKey);

      return deps.client.$transaction(async (tx) => {
        if (board) await deps.lockBoard(tx, board.id, deps.databaseUrl);

        const again = await existingByKey(tx, idempotencyKey, actor.id);
        if (again) {
          return { ...base, status: "exists", submissionId: again.id, projection: "not-projected" };
        }

        const boardMeta = await readBoardMetadata(tx, board?.id);
        const resolution = resolveAssemblyMetadata({
          board: boardMeta,
          lineFallback: formatLineLabel(lineKey),
        });
        const applied = { ...resolution.applied };
        if (!applied.lineNo) applied.lineNo = formatLineLabel(lineKey);
        const metadataError = missingRequiredMetadataMessage(
          { ...resolution, applied },
          storedMetadataEntries(
            DLR_STORED_METADATA,
            new Set(context.fields.filter((field) => field.isRequired).map((field) => field.label)),
          ).map((entry) => (entry.key === "lineNo" ? { ...entry, required: false } : entry)),
        );
        if (metadataError) throw new DefectReportValidationError(metadataError);
        for (const [key, label] of Object.entries(DLR_STORED_METADATA) as Array<
          [keyof typeof applied, string]
        >) {
          if (!label) continue;
          const value = applied[key] ?? "";
          values[label] = value;
          const fieldId = fieldIdByLabel.get(label);
          if (!fieldId) continue;
          const row = valueCreates.find((item) => item.fieldId === fieldId);
          if (row) row.value = value;
          else valueCreates.push({ fieldId, value });
        }

        const created = await tx.formSubmission.create({
          data: {
            formVersionId: context.versionId,
            status: SubmissionStatus.PENDING,
            productionDayKey: capture.productionDayKey,
            productionLineKey: lineKey,
            idempotencyKey,
            createdBy: actor.id,
            updatedBy: actor.id,
            values: { create: valueCreates },
          },
          select: { id: true },
        });

        let projection: ProjectionOutcome = "no-board";
        if (board && reportOwned) {
          const result = await recalculateSlotInTx(tx, {
            board,
            dayKey: capture.productionDayKey,
            lineKey,
            slotLabel: capture.slotLabel,
            dlrFormId: context.formId,
            actor,
            reason: "created",
            sourceSubmissionId: created.id,
            now: deps.now(),
          });
          projection = result.changed ? "applied" : "unchanged";
        } else if (board) {
          projection = "legacy";
        }

        return { ...base, status: "created" as const, submissionId: created.id, projection };
      }, lockedTransactionOptions(deps.databaseUrl));
    }, deps.retry);
  } catch (error) {
    if (isP2002(error)) return exists();
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Update and status change
// ---------------------------------------------------------------------------

export type DefectReportRecord = {
  id: string;
  idempotencyKey: string | null;
  productionDayKey: string | null;
  productionLineKey: string | null;
  status: SubmissionStatus;
  formVersion: {
    formId: string;
    form?: { name: string };
    fields: Array<{ id: string; label: string; isRequired?: boolean }>;
  };
};

export function isV2DefectReport(
  submission: { idempotencyKey?: string | null; formVersion: { form: { name: string } } },
): boolean {
  return (
    submission.formVersion.form.name === DEFECT_LOSS_REPORT_FORM_NAME &&
    submission.idempotencyKey != null
  );
}

export type UpdateDefectReportResult = {
  submissionId: string;
  noop: boolean;
  projection: ProjectionOutcome;
  /** Set when something was written: the status before and after, as decided under the lock. */
  previousStatus?: SubmissionStatus;
  status?: SubmissionStatus;
  /** True when this transaction already wrote SUBMISSION_UPDATED. The action must not write another. */
  submissionAuditWritten?: boolean;
};

export const DLR_CANCEL_FORBIDDEN_MESSAGE =
  "Only the reporter or an administrator can cancel this defect report.";
export const STATUS_CHANGE_FORBIDDEN_MESSAGE = "Only administrators can change submission status";

/**
 * What the caller is doing, checked against the row as stored under the lock:
 * - `edit`: a record save (edit permission; admins may change status from `baseStatus`)
 * - `cancel`: admins, or the reporter while Pending / Needs Revision
 * - `status`: the admin status menu (including reactivating a cancelled report)
 */
export type DefectReportChange =
  | { mode: "edit"; status: SubmissionStatus; baseStatus?: SubmissionStatus }
  | { mode: "cancel" }
  | { mode: "status"; status: SubmissionStatus };

function authorizeDefectReportChange(
  change: DefectReportChange,
  current: { status: SubmissionStatus; createdBy: string },
  actor: ProjectionActor,
): SubmissionStatus {
  const role = actor.role === UserRole.ADMIN ? UserRole.ADMIN : UserRole.STANDARD_USER;
  switch (change.mode) {
    case "edit":
      if (
        !canEditSubmission(
          { ...current, formName: DEFECT_LOSS_REPORT_FORM_NAME },
          actor.id,
          role,
        )
      ) {
        throw new DefectReportForbiddenError(EDIT_FORBIDDEN_MESSAGE);
      }
      return resolveSaveStatus({
        role,
        requested: change.status,
        base: change.baseStatus,
        current: current.status,
      });
    case "cancel": {
      const reporterMayCancel =
        current.createdBy === actor.id &&
        (current.status === SubmissionStatus.PENDING ||
          current.status === SubmissionStatus.NEEDS_REVISION);
      if (role !== UserRole.ADMIN && !reporterMayCancel) {
        throw new DefectReportForbiddenError(DLR_CANCEL_FORBIDDEN_MESSAGE);
      }
      return SubmissionStatus.CANCELLED;
    }
    case "status":
      if (role !== UserRole.ADMIN) throw new DefectReportForbiddenError(STATUS_CHANGE_FORBIDDEN_MESSAGE);
      return change.status;
  }
}

/**
 * Edit values and/or status of a v2 DLR under the target board's row lock,
 * then fully recalculate its slot. Captured fields stay immutable unless
 * `destinationSlot` names another schedule slot. Permission, the written
 * status and the stale check are decided inside the lock; an identical retry
 * succeeds as a no-op. Never creates a board.
 */
export async function updateDefectReport(
  input: {
    submission: DefectReportRecord;
    values: Array<{ fieldId: string; value: string }>;
    change: DefectReportChange;
    expectedUpdatedAt?: string;
    /** Authorized hour correction. Ignored unless this is an edit. */
    destinationSlot?: string;
  },
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<UpdateDefectReportResult> {
  const { submission, change } = input;
  const context = await getDlrV2Context(deps.client);
  const dayKey = submission.productionDayKey;
  const lineKey = normalizeLineKey(submission.productionLineKey);

  const fieldLabelById = new Map(submission.formVersion.fields.map((f) => [f.id, f.label]));
  const fieldIdByLabel = new Map(submission.formVersion.fields.map((f) => [f.label, f.id]));
  const submittedByLabel: Record<string, string> = {};
  for (const v of input.values) {
    const label = fieldLabelById.get(v.fieldId);
    if (
      label === undefined ||
      DLR_CAPTURED_FIELD_LABELS.includes(label) ||
      DLR_METADATA_LABELS.has(label) ||
      isDefectTotalLabel(label)
    ) {
      continue;
    }
    submittedByLabel[label] = v.value;
  }

  return withLockRetry(async () => {
    const board = dayKey ? await deps.findBoard(dayKey, lineKey) : null;
    const reportOwned = reportOwnsDefectCells(dayKey, context?.cutoverDayKey ?? null);

    return deps.client.$transaction(async (tx) => {
      await deps.lockBoard(tx, board?.id ?? submission.id, deps.databaseUrl);

      const current = await tx.formSubmission.findUnique({
        where: { id: submission.id },
        select: {
          updatedAt: true,
          status: true,
          createdBy: true,
          values: { select: { fieldId: true, value: true, field: { select: { label: true } } } },
        },
      });
      if (!current) throw new Error("Submission not found");

      const storedByFieldId = new Map(current.values.map((v) => [v.fieldId, v.value ?? ""]));
      const storedByLabel: Record<string, string> = {};
      for (const v of current.values) storedByLabel[v.field.label] = v.value ?? "";
      if (change.mode === "edit") {
        const boardMeta = await readBoardMetadata(tx, board?.id);
        const resolution = resolveAssemblyMetadata({
          board: boardMeta,
          existing: {
            process: "",
            lineNo: storedByLabel[DLR_LABELS.lineNo] ?? "",
            partName: storedByLabel[DLR_LABELS.partName] ?? "",
            partNo: storedByLabel[DLR_LABELS.partNumber] ?? "",
          },
          lineFallback: formatLineLabel(lineKey),
        });
        const metadataError = missingRequiredMetadataMessage(
          resolution,
          storedMetadataEntries(
            DLR_STORED_METADATA,
            new Set(
              submission.formVersion.fields.filter((field) => field.isRequired).map((field) => field.label),
            ),
          ),
        );
        if (metadataError) throw new DefectReportValidationError(metadataError);
        for (const [key, label] of Object.entries(DLR_STORED_METADATA) as Array<
          [keyof typeof resolution.applied, string]
        >) {
          if (!label || !fieldIdByLabel.has(label)) continue;
          submittedByLabel[label] = resolution.applied[key] ?? "";
        }
      }
      const editedByLabel = normalizeDefectQuantities(submittedByLabel);
      const editable = Object.entries(editedByLabel).map(([label, value]) => ({
        fieldId: fieldIdByLabel.get(label)!,
        value,
      }));
      const merged: Record<string, string> = { ...storedByLabel, ...editedByLabel };

      const totalWrites = Object.entries(recalculateDefectTotals(merged))
        .filter(([label]) => fieldIdByLabel.has(label))
        .map(([label, value]) => ({ fieldId: fieldIdByLabel.get(label)!, value }));
      const writes = [...editable, ...totalWrites];
      const unchangedValues = writes.every((v) => (storedByFieldId.get(v.fieldId) ?? "") === v.value);
      const storedSlot = (storedByLabel[DLR_V2_FIELD_LABELS.pmbSlot] ?? "").trim();
      const requestedSlot =
        change.mode === "edit" ? input.destinationSlot?.trim() ?? "" : "";
      const noop = { submissionId: submission.id, noop: true, projection: "not-projected" as const };

      if (change.mode === "cancel" && current.status === SubmissionStatus.CANCELLED && unchangedValues) {
        return noop;
      }
      const nextStatus = authorizeDefectReportChange(change, current, actor);
      if (requestedSlot && !isProductionSlot(requestedSlot)) {
        throw new DefectReportValidationError(INVALID_DESTINATION_SLOT_MESSAGE);
      }
      const slotMove = requestedSlot.length > 0 && requestedSlot !== storedSlot;
      const identical = current.status === nextStatus && unchangedValues && !slotMove;

      if (input.expectedUpdatedAt) {
        const expectedMs = new Date(input.expectedUpdatedAt).getTime();
        if (Number.isNaN(expectedMs) || current.updatedAt.getTime() !== expectedMs) {
          if (identical) return noop;
          throw new StaleRecordError();
        }
      }
      if (identical) return noop;
      if (editable.length > 0) requireSomeDefect(merged, ZERO_QUANTITY_EDIT_MESSAGE);

      if (slotMove) {
        if (!board || !reportOwned || !context || !dayKey || !storedSlot) {
          throw new DefectReportValidationError(SLOT_MOVE_UNAVAILABLE_MESSAGE);
        }
        const slotFieldId = fieldIdByLabel.get(DLR_V2_FIELD_LABELS.pmbSlot);
        const shiftFieldId = fieldIdByLabel.get(DLR_LABELS.shift);
        if (!slotFieldId || !shiftFieldId) {
          throw new DefectReportValidationError(SLOT_MOVE_UNAVAILABLE_MESSAGE);
        }
        for (const slotLabel of [storedSlot, requestedSlot]) {
          const field = await tx.formField.findFirst({
            where: {
              formVersionId: board.formVersionId,
              label: getSlotFieldLabel(slotLabel, "Defective Qty"),
            },
            select: { id: true },
          });
          if (!field) throw new DefectReportValidationError(SLOT_MOVE_UNAVAILABLE_MESSAGE);
        }
        writes.push(
          { fieldId: slotFieldId, value: requestedSlot },
          { fieldId: shiftFieldId, value: shiftForSlot(requestedSlot) },
        );
      }

      const now = deps.now();
      await tx.formSubmission.update({
        where: { id: submission.id },
        data: { status: nextStatus, updatedBy: actor.id, updatedAt: now },
      });
      for (const v of writes) {
        await tx.submissionValue.upsert({
          where: { submissionId_fieldId: { submissionId: submission.id, fieldId: v.fieldId } },
          create: { submissionId: submission.id, fieldId: v.fieldId, value: v.value },
          update: { value: v.value, updatedAt: now },
        });
      }

      let projection: ProjectionOutcome = board ? "legacy" : "no-board";
      const slotLabel = slotMove ? storedSlot : (merged[DLR_V2_FIELD_LABELS.pmbSlot] ?? "").trim();
      if (slotMove && board && reportOwned && context && dayKey) {
        const correction = {
          alwaysAudit: true as const,
          originalSlot: storedSlot,
          destinationSlot: requestedSlot,
        };
        const original = await recalculateSlotInTx(tx, {
          board,
          dayKey,
          lineKey,
          slotLabel: storedSlot,
          dlrFormId: context.formId,
          actor,
          reason: "slot-corrected",
          sourceSubmissionId: submission.id,
          now,
          correction,
        });
        const destination = await recalculateSlotInTx(tx, {
          board,
          dayKey,
          lineKey,
          slotLabel: requestedSlot,
          dlrFormId: context.formId,
          actor,
          reason: "slot-corrected",
          sourceSubmissionId: submission.id,
          now,
          correction,
        });
        await tx.auditLog.create({
          data: {
            action: AuditAction.SUBMISSION_UPDATED,
            entityType: "Submission",
            entityId: submission.id,
            entityName: DEFECT_LOSS_REPORT_FORM_NAME,
            actorId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            details: { originalSlot: storedSlot, destinationSlot: requestedSlot },
          },
        });
        projection = original.changed || destination.changed ? "applied" : "unchanged";
        return {
          submissionId: submission.id,
          noop: false,
          projection,
          previousStatus: current.status,
          status: nextStatus,
          submissionAuditWritten: true,
        };
      }
      if (board && reportOwned && context && dayKey && slotLabel) {
        const result = await recalculateSlotInTx(tx, {
          board,
          dayKey,
          lineKey,
          slotLabel,
          dlrFormId: context.formId,
          actor,
          reason: current.status !== nextStatus ? `status:${nextStatus}` : "edited",
          sourceSubmissionId: submission.id,
          now,
        });
        projection = result.changed ? "applied" : "unchanged";
      }
      return {
        submissionId: submission.id,
        noop: false,
        projection,
        previousStatus: current.status,
        status: nextStatus,
      };
    }, lockedTransactionOptions(deps.databaseUrl));
  }, deps.retry);
}

// ---------------------------------------------------------------------------
// Self-healing
// ---------------------------------------------------------------------------

/**
 * Recalculate report-owned boards under each board's lock and write only the
 * slots that differ (with audit). Days before the hourly source day stay as
 * they are unless they were already report-owned by the publish cutover.
 */
export async function selfHealDerivedBoards(
  dayKey: string,
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<{ boardsChecked: number; slotsChanged: number }> {
  const context = await getDlrV2Context(deps.client);
  if (!context || !reportOwnsDefectCells(dayKey, context.cutoverDayKey)) {
    return { boardsChecked: 0, slotsChanged: 0 };
  }

  const pmbForm = await deps.client.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!pmbForm) return { boardsChecked: 0, slotsChanged: 0 };

  const rows = await deps.client.formSubmission.findMany({
    where: { productionDayKey: dayKey, formVersion: { formId: pmbForm.id } },
    select: {
      id: true,
      formVersionId: true,
      productionDayKey: true,
      productionLineKey: true,
      lifecycleStatus: true,
      createdAt: true,
      updatedAt: true,
      values: {
        where: { field: { label: { endsWith: " — Defective Qty" } } },
        select: { value: true, field: { select: { label: true } } },
      },
    },
  });
  const boards = selectCanonicalBoardsByLine(rows, dayKey);
  const events = await loadEventsForDay(deps.client, context.formId, dayKey);

  let slotsChanged = 0;
  for (const board of boards) {
    if (!reportOwnsDefectCells(board.productionDayKey, context.cutoverDayKey)) continue;
    const lineKey = normalizeLineKey(board.productionLineKey);
    const current = new Map(board.values.map((v) => [v.field.label, v.value ?? ""]));
    const differing = ALL_SLOTS.filter((slotLabel) => {
      const target = { dayKey, lineKey, slotLabel };
      if (!events.some((event) => isEligibleDefectEvent(event, target))) return false;
      const expected = formatDefectCellValue(sumEligibleDefectTotals(events, target));
      return (current.get(getSlotFieldLabel(slotLabel, "Defective Qty")) ?? "") !== expected;
    });
    if (differing.length === 0) continue;

    slotsChanged += await withLockRetry(
      () =>
        deps.client.$transaction(async (tx) => {
          await deps.lockBoard(tx, board.id, deps.databaseUrl);
          let changed = 0;
          for (const slotLabel of differing) {
            const result = await recalculateSlotInTx(tx, {
              board,
              dayKey,
              lineKey,
              slotLabel,
              dlrFormId: context.formId,
              actor,
              reason: "self-heal",
              now: deps.now(),
            });
            if (result.changed) changed++;
          }
          return changed;
        }, lockedTransactionOptions(deps.databaseUrl)),
      deps.retry,
    );
  }
  return { boardsChecked: boards.length, slotsChanged };
}
