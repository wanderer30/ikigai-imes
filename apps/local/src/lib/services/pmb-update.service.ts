import {
  LifecycleStatus,
  type Prisma,
  type PrismaClient,
  SubmissionStatus,
  type UserRole,
} from "@prisma/client";
import {
  HEADER_FIELD_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
  type SlotFieldKey,
} from "@/lib/constants/management-board";
import { calcShiftSlotsClean, type SlotCalcResult } from "@/lib/management-board/slot-calculations";
import {
  INVALID_LINE_KEY_MESSAGE,
  isValidLineKey,
  lineKeysMatch,
  normalizeLineKey,
} from "@/lib/assembly/shared-records";
import {
  lockedTransactionOptions,
  withLockRetry,
  type LockRetryOptions,
} from "@/lib/services/assembly-record-lock";
import { lockActiveBoardRow } from "@/lib/services/production-count-lock";
import { requireWholeQuantityText, wholeQuantityLabelMessage } from "@/lib/quantities/whole-quantity";
import { StaleRecordError } from "@/lib/services/pmb-defect-projection.service";
import {
  EDIT_FORBIDDEN_MESSAGE,
  canEditSubmission,
  resolveSaveStatus,
} from "@/lib/submission-access";
import { isAcceptableDemoActualWrite } from "@/lib/management-board/generate-demo-quantities";

/** Written by the production counter (Actual Quantity) or recalculated on the server. */
const SERVER_OWNED_SLOT_FIELDS: readonly SlotFieldKey[] = [
  "Actual Quantity",
  "Plan Sum",
  "Actual Sum",
  "Difference",
  "Difference Sum",
];

/** Actual Quantity is normally server-owned; demo-shaped completed-slot writes are the only exception. */
function isServerOwnedLabel(
  label: string,
  derivedDefects: boolean,
  options: {
    value: string;
    productionDayKey: string | null | undefined;
    now: Date;
  },
): boolean {
  if (!serverOwnedLabels(derivedDefects).has(label)) return false;
  if (
    label.endsWith(" — Actual Quantity") &&
    isAcceptableDemoActualWrite({
      fieldLabel: label,
      value: options.value,
      productionDayKey: options.productionDayKey,
      now: options.now,
    })
  ) {
    return false;
  }
  return true;
}

const CALCULATED_SLOT_FIELDS: ReadonlyArray<[SlotFieldKey, keyof SlotCalcResult]> = [
  ["Plan Sum", "planSum"],
  ["Actual Sum", "actualSum"],
  ["Difference", "difference"],
  ["Difference Sum", "differenceSum"],
];

/** Date stays immutable after save. Line No. may change when reassignment is safe. */
const IDENTITY_LABELS: readonly string[] = [HEADER_FIELD_LABELS.date];

export const PMB_RELOAD_MESSAGE =
  "This board page is out of date. Reload the page and enter your change again.";

export class PmbIdentityLockedError extends Error {
  constructor() {
    super("Date can't be changed on a saved Production Management Board.");
    this.name = "PmbIdentityLockedError";
  }
}

export class PmbLineChangeBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PmbLineChangeBlockedError";
  }
}

export const PMB_LINE_HAS_DEFECTS_MESSAGE =
  "Can't change Line No. while this line has defect reports for today. Keep them on this line, or cancel them first.";

export const PMB_LINE_TAKEN_MESSAGE =
  "That Line No. already has a Production Management Board for this day.";

/** Longer messages are treated as technical by toErrorMessage and replaced with a generic one. */
const CONFLICT_MESSAGE_MAX_LENGTH = 200;
const CONFLICT_MESSAGE_SUFFIX =
  " since you opened this board. Reload the page and enter your change again.";

function conflictMessage(labels: string[]): string {
  let changed: string;
  if (labels.length <= 1) changed = labels[0] ?? "a field";
  else if (labels.length === 2) changed = `${labels[0]} and ${labels[1]}`;
  else changed = `${labels[0]}, ${labels[1]} and ${labels.length - 2} more`;
  const message = `Someone else changed ${changed}${CONFLICT_MESSAGE_SUFFIX}`;
  if (message.length <= CONFLICT_MESSAGE_MAX_LENGTH) return message;
  return `Someone else changed ${labels.length} fields${CONFLICT_MESSAGE_SUFFIX}`;
}

export class PmbFieldConflictError extends StaleRecordError {
  constructor(readonly labels: string[]) {
    super(conflictMessage(labels));
    this.name = "PmbFieldConflictError";
  }
}

/** Client-entered counts: Plan Quantity always, Defective Qty when it isn't server-owned. */
const COUNT_SLOT_LABELS: ReadonlySet<string> = new Set(
  [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS].flatMap((slot) =>
    (["Plan Quantity", "Defective Qty"] as const).map((field) => getSlotFieldLabel(slot, field)),
  ),
);

/** Counts are validated and normalized ("007" → "7"); other values pass through. */
function normalizeSlotCount(label: string, value: string): string {
  return COUNT_SLOT_LABELS.has(label)
    ? requireWholeQuantityText(value, wholeQuantityLabelMessage(label))
    : value;
}

/**
 * `derivedDefects` is true only on report-owned days. Those days drop a typed
 * Defective Qty. Legacy days keep it. Actual Quantity and the calculated sums
 * stay in this set on every day.
 */
function serverOwnedLabels(derivedDefects: boolean): Set<string> {
  const labels = new Set<string>();
  for (const slot of [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS]) {
    for (const field of SERVER_OWNED_SLOT_FIELDS) labels.add(getSlotFieldLabel(slot, field));
    if (derivedDefects) labels.add(getSlotFieldLabel(slot, "Defective Qty"));
  }
  return labels;
}

const norm = (value: string | null | undefined) => (value ?? "").trim();

const NUMERIC_RE = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Trimmed equality; numeric strings compare by value ("5" = "5.0" = "05"). */
export function sameFieldValue(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = norm(a);
  const y = norm(b);
  if (x === y) return true;
  return NUMERIC_RE.test(x) && NUMERIC_RE.test(y) && Number(x) === Number(y);
}

function serializeCalc(value: number | string | ""): string {
  return value === "" ? "" : String(value);
}

/**
 * Calculated slot fields (by field id) from Plan Quantity and Actual Quantity.
 * Shift 1 and Shift 2 share one running Plan Sum / Actual Sum for the
 * production day (Shift 1 slots first, then Shift 2).
 */
function calculatedSlotValues(
  idByLabel: Map<string, string>,
  valueOf: (label: string) => string,
): Map<string, string> {
  const out = new Map<string, string>();
  const allSlots = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS] as const;
  const rows = calcShiftSlotsClean(
    allSlots.map((slot) => ({
      planQty: norm(valueOf(getSlotFieldLabel(slot, "Plan Quantity"))),
      actualQty: norm(valueOf(getSlotFieldLabel(slot, "Actual Quantity"))),
    })),
  );
  allSlots.forEach((slot, i) => {
    for (const [field, key] of CALCULATED_SLOT_FIELDS) {
      const id = idByLabel.get(getSlotFieldLabel(slot, field));
      if (id) out.set(id, serializeCalc(rows[i]![key]));
    }
  });
  return out;
}

/**
 * Values for a new PMB from a generic create. Server-owned slot fields are never
 * taken from the client (a new board has no counter Actual Quantity yet), except
 * demo-shaped Actual Quantity on completed slots. Calculated fields are
 * recomputed from the submitted Plan Quantity and any accepted Actual Quantity.
 */
export function prepareNewPmbValues(input: {
  fields: Array<{ id: string; label: string }>;
  values: Array<{ fieldId: string; value: string }>;
  derivedDefects: boolean;
  productionDayKey?: string | null;
  now?: Date;
}): Array<{ fieldId: string; value: string }> {
  const labelById = new Map(input.fields.map((f) => [f.id, f.label]));
  const idByLabel = new Map(input.fields.map((f) => [f.label, f.id]));
  const now = input.now ?? new Date();
  const dateFieldId = idByLabel.get(HEADER_FIELD_LABELS.date);
  const dayFromValues =
    input.productionDayKey ??
    (dateFieldId
      ? input.values.find((row) => row.fieldId === dateFieldId)?.value?.trim().slice(0, 10)
      : undefined);

  const kept = new Map<string, string>();
  for (const { fieldId, value } of input.values) {
    const label = labelById.get(fieldId);
    if (label === undefined) continue;
    if (
      isServerOwnedLabel(label, input.derivedDefects, {
        value,
        productionDayKey: dayFromValues,
        now,
      })
    ) {
      continue;
    }
    kept.set(
      fieldId,
      label.endsWith(" — Actual Quantity")
        ? requireWholeQuantityText(value, wholeQuantityLabelMessage(label))
        : normalizeSlotCount(label, value),
    );
  }
  const valueOf = (label: string) => {
    const id = idByLabel.get(label);
    return id ? (kept.get(id) ?? "") : "";
  };
  for (const [id, value] of calculatedSlotValues(idByLabel, valueOf)) {
    if (value !== "") kept.set(id, value);
  }
  return [...kept].map(([fieldId, value]) => ({ fieldId, value }));
}

export type PmbUpdatePlan = {
  writes: Array<{ fieldId: string; value: string }>;
  conflicts: string[];
  identityViolations: string[];
};

/**
 * Per-field merge for a PMB save. Only fields whose submitted value differs from
 * what is stored are written, and only if the stored value still equals the
 * value the user started from (`base`; a missing entry means it was empty).
 * Server-owned slot fields are never taken from the client, except demo-shaped
 * Actual Quantity on completed slots. Calculated fields are recomputed from the
 * merged Plan Quantity and Actual Quantity (stored or demo-accepted).
 */
export function planPmbUpdate(input: {
  fields: Array<{ id: string; label: string }>;
  stored: Map<string, string>;
  incoming: Array<{ fieldId: string; value: string }>;
  base: Map<string, string>;
  derivedDefects: boolean;
  productionDayKey?: string | null;
  now?: Date;
}): PmbUpdatePlan {
  const labelById = new Map(input.fields.map((f) => [f.id, f.label]));
  const idByLabel = new Map(input.fields.map((f) => [f.label, f.id]));
  const now = input.now ?? new Date();
  const dateFieldId = idByLabel.get(HEADER_FIELD_LABELS.date);
  const productionDayKey =
    input.productionDayKey ??
    (dateFieldId ? (input.stored.get(dateFieldId) ?? "").trim().slice(0, 10) : "");

  const writes = new Map<string, string>();
  const conflicts: string[] = [];
  const identityViolations: string[] = [];

  for (const { fieldId, value: raw } of input.incoming) {
    const label = labelById.get(fieldId);
    if (label === undefined) continue;
    if (
      isServerOwnedLabel(label, input.derivedDefects, {
        value: raw,
        productionDayKey,
        now,
      })
    ) {
      continue;
    }
    const value = label.endsWith(" — Actual Quantity")
      ? requireWholeQuantityText(raw, wholeQuantityLabelMessage(label))
      : normalizeSlotCount(label, raw);
    const stored = input.stored.get(fieldId);
    if (sameFieldValue(value, stored)) continue;
    if (IDENTITY_LABELS.includes(label)) {
      identityViolations.push(label);
      continue;
    }
    if (!sameFieldValue(stored, input.base.get(fieldId))) {
      conflicts.push(label);
      continue;
    }
    writes.set(fieldId, value);
  }

  const merged = (label: string) => {
    const id = idByLabel.get(label);
    if (!id) return "";
    return writes.has(id) ? writes.get(id)! : (input.stored.get(id) ?? "");
  };
  for (const [id, next] of calculatedSlotValues(idByLabel, merged)) {
    if (norm(input.stored.get(id)) !== next) writes.set(id, next);
  }

  return {
    writes: [...writes].map(([fieldId, value]) => ({ fieldId, value })),
    conflicts,
    identityViolations,
  };
}

type TxClient = Prisma.TransactionClient;

export type PmbUpdateDeps = {
  client: PrismaClient;
  databaseUrl: string | null | undefined;
  now: () => Date;
  lockBoard: typeof lockActiveBoardRow;
  retry?: LockRetryOptions;
};

export function createPmbUpdateDeps(client: PrismaClient, overrides: Partial<PmbUpdateDeps> = {}): PmbUpdateDeps {
  return {
    client,
    databaseUrl: overrides.databaseUrl === undefined ? process.env.DATABASE_URL : overrides.databaseUrl,
    now: overrides.now ?? (() => new Date()),
    lockBoard: overrides.lockBoard ?? lockActiveBoardRow,
    retry: overrides.retry,
  };
}

export type PmbUpdateResult = {
  noop: boolean;
  written: number;
  previousStatus: SubmissionStatus;
  status: SubmissionStatus;
};

/**
 * Save a PMB edit under the board-row lock (the same lock the Pi count path
 * takes). Frequent Pi updates never cause a conflict: only a field the user
 * changed that someone else also changed since `base` does. Date stays
 * immutable. Line No. may change and updates productionLineKey when safe.
 * Edit permission and the written status are decided from the row as stored
 * under the lock.
 */
export async function updateManagementBoard(
  input: {
    submissionId: string;
    fields: Array<{ id: string; label: string }>;
    incoming: Array<{ fieldId: string; value: string }>;
    base: Array<{ fieldId: string; value: string }> | undefined;
    status: SubmissionStatus;
    baseStatus: SubmissionStatus | undefined;
    derivedDefects: boolean;
    actorId: string;
    actorRole: UserRole;
  },
  deps: PmbUpdateDeps,
): Promise<PmbUpdateResult> {
  if (!input.base) throw new StaleRecordError(PMB_RELOAD_MESSAGE);
  const base = new Map(input.base.map((b) => [b.fieldId, b.value]));
  const lineNoFieldId = input.fields.find((field) => field.label === HEADER_FIELD_LABELS.lineNo)?.id;

  return withLockRetry(
    () =>
      deps.client.$transaction(async (tx: TxClient) => {
        await deps.lockBoard(tx, input.submissionId, deps.databaseUrl);
        const current = await tx.formSubmission.findUnique({
          where: { id: input.submissionId },
          select: {
            status: true,
            createdBy: true,
            productionDayKey: true,
            productionLineKey: true,
            values: { select: { fieldId: true, value: true } },
          },
        });
        if (!current) throw new Error("Submission not found");
        if (
          !canEditSubmission(
            { createdBy: current.createdBy, status: current.status, formName: MANAGEMENT_BOARD_FORM_NAME },
            input.actorId,
            input.actorRole,
          )
        ) {
          throw new Error(EDIT_FORBIDDEN_MESSAGE);
        }

        const plan = planPmbUpdate({
          fields: input.fields,
          stored: new Map(current.values.map((v) => [v.fieldId, v.value ?? ""])),
          incoming: input.incoming,
          base,
          derivedDefects: input.derivedDefects,
          productionDayKey: current.productionDayKey,
          now: deps.now(),
        });
        if (plan.identityViolations.length > 0) throw new PmbIdentityLockedError();
        if (plan.conflicts.length > 0) throw new PmbFieldConflictError(plan.conflicts);

        const lineNoWrite = lineNoFieldId
          ? plan.writes.find((write) => write.fieldId === lineNoFieldId)
          : undefined;
        let nextProductionLineKey = normalizeLineKey(current.productionLineKey);
        if (lineNoWrite) {
          nextProductionLineKey = normalizeLineKey(lineNoWrite.value);
          if (nextProductionLineKey === null) {
            throw new PmbLineChangeBlockedError("Line No. is required.");
          }
          if (!isValidLineKey(nextProductionLineKey)) {
            throw new PmbLineChangeBlockedError(INVALID_LINE_KEY_MESSAGE);
          }
          // Persist trimmed free-text as the submission value as well.
          lineNoWrite.value = nextProductionLineKey;
          if (!lineKeysMatch(nextProductionLineKey, current.productionLineKey)) {
            const dayKey = current.productionDayKey;
            if (!dayKey) {
              throw new PmbLineChangeBlockedError(
                "Can't change Line No. until this board has a production date.",
              );
            }
            const [categoryCount, dlrCount] = await Promise.all([
              tx.categoryDefectReport.count({
                where: {
                  productionDayKey: dayKey,
                  productionLineKey: current.productionLineKey,
                  status: { not: SubmissionStatus.CANCELLED },
                },
              }),
              tx.formSubmission.count({
                where: {
                  productionDayKey: dayKey,
                  productionLineKey: current.productionLineKey,
                  idempotencyKey: { startsWith: "dlr:" },
                  status: { not: SubmissionStatus.CANCELLED },
                },
              }),
            ]);
            if (categoryCount > 0 || dlrCount > 0) {
              throw new PmbLineChangeBlockedError(PMB_LINE_HAS_DEFECTS_MESSAGE);
            }
            const taken = await tx.formSubmission.findFirst({
              where: {
                id: { not: input.submissionId },
                formVersion: { form: { name: MANAGEMENT_BOARD_FORM_NAME } },
                productionDayKey: dayKey,
                productionLineKey: nextProductionLineKey,
                lifecycleStatus: LifecycleStatus.ACTIVE,
              },
              select: { id: true },
            });
            if (taken) throw new PmbLineChangeBlockedError(PMB_LINE_TAKEN_MESSAGE);
          }
        }

        const nextStatus = resolveSaveStatus({
          role: input.actorRole,
          requested: input.status,
          base: input.baseStatus,
          current: current.status,
        });
        const lineKeyChanged = !lineKeysMatch(nextProductionLineKey, current.productionLineKey);
        const result = { previousStatus: current.status, status: nextStatus };
        if (plan.writes.length === 0 && nextStatus === current.status && !lineKeyChanged) {
          return { ...result, noop: true, written: 0 };
        }

        const now = deps.now();
        await tx.formSubmission.update({
          where: { id: input.submissionId },
          data: {
            status: nextStatus,
            updatedBy: input.actorId,
            updatedAt: now,
            ...(lineKeyChanged ? { productionLineKey: nextProductionLineKey } : {}),
          },
        });
        for (const w of plan.writes) {
          await tx.submissionValue.upsert({
            where: { submissionId_fieldId: { submissionId: input.submissionId, fieldId: w.fieldId } },
            create: { submissionId: input.submissionId, fieldId: w.fieldId, value: w.value },
            update: { value: w.value, updatedAt: now },
          });
        }
        return { ...result, noop: false, written: plan.writes.length };
      }, lockedTransactionOptions(deps.databaseUrl)),
    deps.retry,
  );
}
