"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useFormState, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { getProductionDayKey } from "@mes/shared";
import { pmbDefectCellsReadOnly } from "@/lib/assembly/manual-defect-entry";
import {
  INVALID_LINE_KEY_MESSAGE,
  isValidLineKey,
  lineKeysMatch,
  normalizeLineKey,
} from "@/lib/assembly/shared-records";
import { toStandardAssemblyLineKey } from "@/lib/assembly/standard-assembly-lines";
import { SubmissionStatus } from "@prisma/client";
import { findSameProductionDaySubmissionAction } from "@/lib/actions/assembly-packet.actions";
import {
  createSubmissionAction,
  updateSubmissionAction,
} from "@/lib/actions/submission.actions";
import {
  getActiveManagementBoardLiveSnapshotAction,
  type ActiveManagementBoardLiveSnapshot,
} from "@/lib/actions/management-board-live.actions";
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import { notifyAssemblyPacketRefresh } from "@/lib/utils/assembly-packet-refresh";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import {
  optionalNumberAllowNegative as optionalNumber,
  type FormFieldRef,
} from "@/lib/utils/dedicated-form-helpers";
import { wholeQuantityField } from "@/lib/quantities/whole-quantity";
import {
  HEADER_FIELD_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  SLOT_FIELDS,
  getSlotFieldLabel,
  isNumberSlotField,
  type SlotFieldKey,
} from "@/lib/constants/management-board";
import {
  calcProductionDaySlotsClean,
  calcProductionDaySlotsForDisplay,
  sumGrandTotals,
  type GrandTotals,
} from "@/lib/management-board/slot-calculations";
import {
  demoActualFieldIdsForSlots,
  generateDemoQuantities,
} from "@/lib/management-board/generate-demo-quantities";

const LIVE_POLL_MS = 4000;

export type BoardSaveStatus =
  | { kind: "saving" }
  | { kind: "unsaved" }
  | { kind: "saved"; at?: Date }
  | { kind: "idle" };

export type ProductionCounterStatus = {
  deviceCode: string | null;
  lastSeenAt: string | null;
  label: string;
  detail: string | null;
};

export type { GrandTotals };
export type { FormFieldRef };

const SLOT_COUNT = 12;

/** Plan and Defective Qty are counts; the rest are server-owned or calculated (Difference may be negative). */
const slotRowSchema = z.object({
  planQty: wholeQuantityField,
  planSum: optionalNumber,
  actualQty: optionalNumber,
  actualSum: optionalNumber,
  difference: optionalNumber,
  differenceSum: optionalNumber,
  defectiveQty: wholeQuantityField,
  reason: z.string().optional(),
  hotMelt: z.string().optional(),
});

/** Report-owned boards: Defective Qty is server-owned and read-only, so it is not validated as an entry. */
const derivedSlotRowSchema = slotRowSchema.extend({ defectiveQty: optionalNumber });

const lineNoSchema = z
  .string()
  .trim()
  .min(1, "Line No. is required")
  .refine((value) => isValidLineKey(value), { message: INVALID_LINE_KEY_MESSAGE });

const managementBoardSchema = z.object({
  date: z.string().min(1, "Date is required"),
  lineNo: lineNoSchema,
  cycleTime: z.string().optional(),
  process: z.string().min(1, "Process is required"),
  partName: z.string().min(1, "Part Name is required"),
  targetEfficiency: optionalNumber,
  workerName1st: z.string().optional(),
  workerName2nd: z.string().optional(),
  partNo: z.string().min(1, "Part No. is required"),
  targetDefect: optionalNumber,
  technician: z.string().optional(),
  model: z.string().optional(),
  contractNo: z.string().optional(),
  shift1Slots: z.array(slotRowSchema).length(SLOT_COUNT),
  shift2Slots: z.array(slotRowSchema).length(SLOT_COUNT),
  endShiftNotes: z.string().optional(),
  approvedBy: z.string().optional(),
});

/**
 * Create and edit both require a trimmed free-text Line No. (synced to productionLineKey).
 */
export function managementBoardSchemaFor(
  mode: "create" | "edit" | "view",
  { defectsDerived = false }: { defectsDerived?: boolean } = {},
) {
  void mode;
  if (!defectsDerived) return managementBoardSchema;
  const slots = z.array(derivedSlotRowSchema).length(SLOT_COUNT);
  return managementBoardSchema.extend({ shift1Slots: slots, shift2Slots: slots });
}

export type ManagementBoardFormValues = z.infer<typeof managementBoardSchema>;
export type SlotRowValues = ManagementBoardFormValues["shift1Slots"][number];

const PI_OWNED_SLOT_KEYS: (keyof SlotRowValues)[] = [
  "actualQty",
  "actualSum",
  "difference",
  "differenceSum",
];

/** Report-owned days: Defective Qty is projected from Defect Loss Reports on the server. */
const DERIVED_SERVER_OWNED_SLOT_KEYS: (keyof SlotRowValues)[] = [
  ...PI_OWNED_SLOT_KEYS,
  "defectiveQty",
];

export function serverOwnedSlotKeys(defectsDerived: boolean): (keyof SlotRowValues)[] {
  return defectsDerived ? DERIVED_SERVER_OWNED_SLOT_KEYS : PI_OWNED_SLOT_KEYS;
}

/**
 * A live snapshot applies only when its fetch started at the generation still current.
 * Saving a category report bumps the generation, so a poll that started earlier cannot
 * write the previous Defective Qty back over the saved total.
 */
export function shouldApplyLiveSnapshot(
  startedGeneration: number,
  currentGeneration: number,
): boolean {
  return startedGeneration === currentGeneration;
}

export type LiveSnapshotAttempt<T> = {
  startedGeneration: number;
  value: T;
};

/** Applies only the attempts that still match the current generation, in order. */
export function valueAfterLiveSnapshots<T>(
  current: T,
  attempts: readonly LiveSnapshotAttempt<T>[],
  currentGeneration: number,
): T {
  let value = current;
  for (const attempt of attempts) {
    if (!shouldApplyLiveSnapshot(attempt.startedGeneration, currentGeneration)) continue;
    value = attempt.value;
  }
  return value;
}

export type { DedicatedFormEditProps };

type UseManagementBoardProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  onLineKeyChange?: (lineKey: string | null) => void;
} & DedicatedFormEditProps;

type ShiftKey = "shift1Slots" | "shift2Slots";

const SLOT_KEY_BY_FIELD: Record<SlotFieldKey, keyof SlotRowValues> = {
  "Plan Quantity": "planQty",
  "Plan Sum": "planSum",
  "Actual Quantity": "actualQty",
  "Actual Sum": "actualSum",
  Difference: "difference",
  "Difference Sum": "differenceSum",
  "Defective Qty": "defectiveQty",
  "Reason for Delay/Advance": "reason",
  "Hot Melt Check/Refill": "hotMelt",
};

function emptySlotRow(): SlotRowValues {
  return {
    planQty: "",
    planSum: "",
    actualQty: "",
    actualSum: "",
    difference: "",
    differenceSum: "",
    defectiveQty: "",
    reason: "",
    hotMelt: "",
  };
}

function getDefaultProductionDateString(): string {
  // Match Today's packet / getProductionDayKey (6:00 AM production-day boundary).
  return getProductionDayKey();
}

function buildDefaultValues(): ManagementBoardFormValues {
  return {
    date: getDefaultProductionDateString(),
    lineNo: "",
    cycleTime: "",
    process: "",
    partName: "",
    targetEfficiency: "",
    workerName1st: "",
    workerName2nd: "",
    partNo: "",
    targetDefect: "",
    technician: "",
    model: "",
    contractNo: "",
    shift1Slots: Array.from({ length: SLOT_COUNT }, () => emptySlotRow()),
    shift2Slots: Array.from({ length: SLOT_COUNT }, () => emptySlotRow()),
    endShiftNotes: "",
    approvedBy: "",
  };
}

function draftStorageKey(formId: string) {
  return `mgmt-board-draft-${formId}`;
}

function parseOptionalNumber(raw: string | undefined): number | "" {
  if (raw === undefined || raw === "") return "";
  const num = Number(raw);
  return Number.isNaN(num) ? "" : num;
}

/** Reverse of mapToSubmissionValues: label → form defaults. */
export function hydrateManagementBoardValues(
  byLabel: Record<string, string>,
): ManagementBoardFormValues {
  const defaults = buildDefaultValues();
  const get = (label: string) => byLabel[label];

  const hydrateSlot = (slotLabel: string): SlotRowValues => {
    const row = emptySlotRow();
    for (const fieldKey of SLOT_FIELDS) {
      const formKey = SLOT_KEY_BY_FIELD[fieldKey];
      const raw = get(getSlotFieldLabel(slotLabel, fieldKey));
      if (raw === undefined) continue;
      if (isNumberSlotField(fieldKey)) {
        row[formKey] = parseOptionalNumber(raw) as never;
      } else {
        row[formKey] = raw as never;
      }
    }
    return row;
  };

  return {
    ...defaults,
    date: get(HEADER_FIELD_LABELS.date) || defaults.date,
    lineNo: get(HEADER_FIELD_LABELS.lineNo) ?? defaults.lineNo,
    cycleTime: get(HEADER_FIELD_LABELS.cycleTime) ?? defaults.cycleTime,
    process: get(HEADER_FIELD_LABELS.process) ?? defaults.process,
    partName: get(HEADER_FIELD_LABELS.partName) ?? defaults.partName,
    targetEfficiency: parseOptionalNumber(get(HEADER_FIELD_LABELS.targetEfficiency)),
    workerName1st: get(HEADER_FIELD_LABELS.workerName1st) ?? defaults.workerName1st,
    workerName2nd: get(HEADER_FIELD_LABELS.workerName2nd) ?? defaults.workerName2nd,
    partNo: get(HEADER_FIELD_LABELS.partNo) ?? defaults.partNo,
    targetDefect: parseOptionalNumber(get(HEADER_FIELD_LABELS.targetDefect)),
    technician: get(HEADER_FIELD_LABELS.technician) ?? defaults.technician,
    model: get(HEADER_FIELD_LABELS.model) ?? defaults.model,
    contractNo: get(HEADER_FIELD_LABELS.contractNo) ?? defaults.contractNo,
    shift1Slots: SHIFT_1_SLOTS.map((slot) => hydrateSlot(slot)),
    shift2Slots: SHIFT_2_SLOTS.map((slot) => hydrateSlot(slot)),
    endShiftNotes: get(HEADER_FIELD_LABELS.endShiftNotes) ?? defaults.endShiftNotes,
    approvedBy: get(HEADER_FIELD_LABELS.approvedBy) ?? defaults.approvedBy,
  };
}

function samePiOwnedValue(
  a: SlotRowValues[keyof SlotRowValues],
  b: SlotRowValues[keyof SlotRowValues],
): boolean {
  return String(a ?? "") === String(b ?? "");
}

/** True when snapshot server-owned values (Pi actuals, derived defects) differ from the form. */
export function havePiOwnedActualsChanged(
  current: { shift1Slots: SlotRowValues[]; shift2Slots: SlotRowValues[] },
  incomingByLabel: Record<string, string>,
  keys: (keyof SlotRowValues)[] = PI_OWNED_SLOT_KEYS,
): boolean {
  const incoming = hydrateManagementBoardValues(incomingByLabel);
  const rowChanged = (left: SlotRowValues | undefined, right: SlotRowValues) =>
    keys.some(
      (key) => !samePiOwnedValue(left?.[key], right[key]),
    );
  return (
    incoming.shift1Slots.some((row, i) => rowChanged(current.shift1Slots[i], row)) ||
    incoming.shift2Slots.some((row, i) => rowChanged(current.shift2Slots[i], row))
  );
}

type PmbValueRow = { fieldId: string; value: string | number | boolean | null };

function serializePmbValue(value: PmbValueRow["value"] | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

/** Field ids of the slot fields the server owns (never sent on save). */
export function serverOwnedFieldIds(
  fieldIdByLabel: Map<string, string>,
  keys: (keyof SlotRowValues)[],
): Set<string> {
  const ids = new Set<string>();
  for (const fieldKey of SLOT_FIELDS) {
    if (!keys.includes(SLOT_KEY_BY_FIELD[fieldKey])) continue;
    for (const slot of [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS]) {
      const id = fieldIdByLabel.get(getSlotFieldLabel(slot, fieldKey));
      if (id) ids.add(id);
    }
  }
  return ids;
}

/**
 * PMB save payload: only the fields the user changed since `base` (the values
 * the edit started from), each with its original value for the server's
 * per-field conflict check. `allowFieldIds` may re-include specific server-owned
 * fields (demo-generated Actual Qty only).
 */
export function buildPmbSavePayload(
  current: PmbValueRow[],
  base: PmbValueRow[],
  skipFieldIds: Set<string>,
  allowFieldIds?: ReadonlySet<string>,
): { values: PmbValueRow[]; baseValues: Array<{ fieldId: string; value: string }> } {
  const baseById = new Map(base.map((row) => [row.fieldId, serializePmbValue(row.value)]));
  const values: PmbValueRow[] = [];
  const baseValues: Array<{ fieldId: string; value: string }> = [];
  for (const row of current) {
    if (skipFieldIds.has(row.fieldId) && !allowFieldIds?.has(row.fieldId)) continue;
    const original = baseById.get(row.fieldId) ?? "";
    if (serializePmbValue(row.value).trim() === original.trim()) continue;
    values.push(row);
    baseValues.push({ fieldId: row.fieldId, value: original });
  }
  return { values, baseValues };
}

export type ServerOwnedSlotUpdate = {
  shift: ShiftKey;
  index: SlotIndex;
  key: keyof SlotRowValues;
  value: SlotRowValues[keyof SlotRowValues];
};

/** Server-owned slot values from a live snapshot that differ from the form. */
export function serverOwnedSlotUpdates(
  current: { shift1Slots: SlotRowValues[]; shift2Slots: SlotRowValues[] },
  incomingByLabel: Record<string, string>,
  keys: (keyof SlotRowValues)[],
): ServerOwnedSlotUpdate[] {
  const incoming = hydrateManagementBoardValues(incomingByLabel);
  const updates: ServerOwnedSlotUpdate[] = [];
  for (const shift of ["shift1Slots", "shift2Slots"] as const) {
    incoming[shift].forEach((row, i) => {
      for (const key of keys) {
        if (!samePiOwnedValue(current[shift][i]?.[key], row[key])) {
          updates.push({ shift, index: i as SlotIndex, key, value: row[key] });
        }
      }
    });
  }
  return updates;
}

/** Applies server-owned updates to an edit snapshot without touching user-editable fields. */
export function applyServerOwnedUpdates(
  snapshot: ManagementBoardFormValues,
  updates: ServerOwnedSlotUpdate[],
): ManagementBoardFormValues {
  if (updates.length === 0) return snapshot;
  const next = {
    ...snapshot,
    shift1Slots: snapshot.shift1Slots.map((row) => ({ ...row })),
    shift2Slots: snapshot.shift2Slots.map((row) => ({ ...row })),
  };
  for (const u of updates) {
    const row = next[u.shift][u.index];
    if (row) (row as Record<string, unknown>)[u.key] = u.value;
  }
  return next;
}

export type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export function slotFieldPath(
  shift: ShiftKey,
  index: SlotIndex,
  key: keyof SlotRowValues,
): `${ShiftKey}.${SlotIndex}.${keyof SlotRowValues & string}` {
  return `${shift}.${index}.${String(key)}` as `${ShiftKey}.${SlotIndex}.${keyof SlotRowValues & string}`;
}

export function useManagementBoard({
  formId,
  formVersionId,
  fields,
  mode = "create",
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
  expectedUpdatedAt: initialExpectedUpdatedAt,
  stayOnPageAfterSave = false,
  lockProductionDate = false,
  lockProductionLine = false,
  defectsDerived: initialDefectsDerived = false,
  lineKey,
  onLineKeyChange,
}: UseManagementBoardProps) {
  const router = useRouter();
  const [defectsDerived, setDefectsDerived] = useState(initialDefectsDerived);
  /** Set when the poll returns a different shared board (for example after 06:00). */
  const [boardReplacedNotice, setBoardReplacedNotice] = useState<string | null>(null);
  const isEditMode = mode === "edit";
  const isViewMode = mode === "view";
  const isHydratedMode = isEditMode || isViewMode;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(
    stayOnPageAfterSave && initialExpectedUpdatedAt
      ? new Date(initialExpectedUpdatedAt)
      : null,
  );
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | undefined>(
    initialExpectedUpdatedAt,
  );
  const [counterStatus, setCounterStatus] = useState<ProductionCounterStatus | null>(
    null,
  );
  /** Assembly ACTIVE board: start read-only until operator clicks Edit. */
  const [boardUiMode, setBoardUiMode] = useState<"view" | "edit">(
    stayOnPageAfterSave ? "view" : "edit",
  );
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateSubmissionId, setDuplicateSubmissionId] = useState<string | null>(
    null,
  );
  const skipDuplicateCheckRef = useRef(false);
  const pendingCreateValuesRef = useRef<ManagementBoardFormValues | null>(null);
  const expectedUpdatedAtRef = useRef(expectedUpdatedAt);
  /** Bumped when a category-report save refreshes the board, so an older poll is ignored. */
  const snapshotGenerationRef = useRef(0);
  const justSavedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editSnapshotRef = useRef<ManagementBoardFormValues | null>(null);
  /** Actual Quantity field ids randomized by Generate Demo Data (cleared on save/cancel). */
  const demoActualFieldIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    expectedUpdatedAtRef.current = expectedUpdatedAt;
  }, [expectedUpdatedAt]);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const initialDefaults = useMemo(
    () =>
      isHydratedMode
        ? hydrateManagementBoardValues(initialValuesByLabel ?? {})
        : buildDefaultValues(),
    [isHydratedMode, initialValuesByLabel],
  );

  const defectsDerivedRef = useRef(defectsDerived);

  const resolver = useCallback<Resolver<ManagementBoardFormValues>>(
    (values, context, options) =>
      (
        zodResolver(
          managementBoardSchemaFor(mode, { defectsDerived: defectsDerivedRef.current }),
        ) as Resolver<ManagementBoardFormValues>
      )(values, context, options),
    [mode],
  );

  const form = useForm<ManagementBoardFormValues>({
    resolver,
    defaultValues: initialDefaults,
  });

  // Keep Line No. on the selected standard short key when the Production line selector owns it.
  useEffect(() => {
    if (!lockProductionLine) return;
    const standard = toStandardAssemblyLineKey(lineKey);
    if (standard) form.setValue("lineNo", standard, { shouldDirty: false });
  }, [lockProductionLine, lineKey, form]);

  const watchedDate = useWatch({ control: form.control, name: "date" });
  const boardDayKey = String(watchedDate ?? "").slice(0, 10);
  const defectCellsReadOnly = pmbDefectCellsReadOnly(defectsDerived, boardDayKey);
  defectsDerivedRef.current = defectCellsReadOnly;

  const watchedShift1 = useWatch({ control: form.control, name: "shift1Slots" });
  const watchedShift2 = useWatch({ control: form.control, name: "shift2Slots" });

  const { shift1: computedShift1, shift2: computedShift2 } = useMemo(() => {
    const day = calcProductionDaySlotsForDisplay(
      (watchedShift1 ?? []).map((row) => row ?? emptySlotRow()),
      (watchedShift2 ?? []).map((row) => row ?? emptySlotRow()),
    );
    return {
      shift1: day.shift1 as SlotRowValues[],
      shift2: day.shift2 as SlotRowValues[],
    };
  }, [watchedShift1, watchedShift2]);

  const grandTotals = useMemo(
    () => sumGrandTotals(computedShift1, computedShift2),
    [computedShift1, computedShift2],
  );

  useEffect(() => {
    // On ACTIVE Assembly board, derived fields must not flip isDirty (Pi poll + calcs).
    const markDirty = !stayOnPageAfterSave;
    const syncShift = (shift: ShiftKey, computed: SlotRowValues[]) => {
      const current = form.getValues(shift);
      computed.forEach((row, index) => {
        const slotIndex = index as SlotIndex;
        const cur = current[slotIndex];
        if (
          cur.planSum !== row.planSum ||
          cur.actualSum !== row.actualSum ||
          cur.difference !== row.difference ||
          cur.differenceSum !== row.differenceSum
        ) {
          form.setValue(slotFieldPath(shift, slotIndex, "planSum"), row.planSum, {
            shouldDirty: markDirty,
          });
          form.setValue(slotFieldPath(shift, slotIndex, "actualSum"), row.actualSum, {
            shouldDirty: markDirty,
          });
          form.setValue(slotFieldPath(shift, slotIndex, "difference"), row.difference, {
            shouldDirty: markDirty,
          });
          form.setValue(slotFieldPath(shift, slotIndex, "differenceSum"), row.differenceSum, {
            shouldDirty: markDirty,
          });
        }
      });
    };

    syncShift("shift1Slots", computedShift1);
    syncShift("shift2Slots", computedShift2);
  }, [computedShift1, computedShift2, form, stayOnPageAfterSave]);

  /**
   * Live values are display-only, so `setValue` (not `resetField`, which skips
   * unregistered read-only cells) without marking anything dirty or touched.
   */
  const applyServerOwnedSnapshot = useCallback(
    (byLabel: Record<string, string>, keys: (keyof SlotRowValues)[]) => {
      const pendingDemoActuals = demoActualFieldIdsRef.current;
      const updates = serverOwnedSlotUpdates(
        { shift1Slots: form.getValues("shift1Slots"), shift2Slots: form.getValues("shift2Slots") },
        byLabel,
        keys,
      ).filter((update) => {
        if (update.key !== "actualQty" || pendingDemoActuals.size === 0) return true;
        const slotLabel =
          update.shift === "shift1Slots" ? SHIFT_1_SLOTS[update.index] : SHIFT_2_SLOTS[update.index];
        if (!slotLabel) return true;
        const fieldId = fieldIdByLabel.get(getSlotFieldLabel(slotLabel, "Actual Quantity"));
        return !fieldId || !pendingDemoActuals.has(fieldId);
      });
      for (const u of updates) {
        form.setValue(slotFieldPath(u.shift, u.index, u.key), u.value as never, {
          shouldDirty: false,
          shouldTouch: false,
        });
      }
      if (editSnapshotRef.current) {
        editSnapshotRef.current = applyServerOwnedUpdates(editSnapshotRef.current, updates);
      }
    },
    [form, fieldIdByLabel],
  );

  const updateCounterFromSnapshot = useCallback(
    (snapshot: ActiveManagementBoardLiveSnapshot) => {
      const device = snapshot.device;
      if (!device) {
        setCounterStatus({
          deviceCode: null,
          lastSeenAt: null,
          label: "Production Counter: None registered for this line",
          detail: null,
        });
        return;
      }
      const identity = [
        device.name,
        device.deviceCode ? `(${device.deviceCode})` : null,
        device.isActive ? null : "· inactive",
        device.otherDeviceCount > 0 ? `· and ${device.otherDeviceCount} more` : null,
      ]
        .filter(Boolean)
        .join(" ");
      if (!device.lastSeenAt) {
        setCounterStatus({
          deviceCode: device.deviceCode,
          lastSeenAt: null,
          label: "Production Counter: No recent counts",
          detail: identity,
        });
        return;
      }
      const timeLabel = new Date(device.lastSeenAt).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setCounterStatus({
        deviceCode: device.deviceCode,
        lastSeenAt: device.lastSeenAt,
        label: "Production Counter: Last update",
        detail: `${timeLabel} · ${identity}`,
      });
    },
    [],
  );

  const applyFetchedSnapshot = useCallback(
    (snapshot: ActiveManagementBoardLiveSnapshot) => {
      if (submissionId && snapshot.submissionId !== submissionId) {
        const shownDay = form.getValues("date");
        setBoardReplacedNotice(
          snapshot.productionDayKey !== shownDay
            ? "A new production day has started. Reload the page to open today's board."
            : "This line's shared board has changed. Reload the page to open it.",
        );
        return;
      }

      updateCounterFromSnapshot(snapshot);
      setDefectsDerived(snapshot.defectsDerived);
      const snapshotDay = String(form.getValues("date") ?? "").slice(0, 10);
      applyServerOwnedSnapshot(
        snapshot.valuesByLabel,
        serverOwnedSlotKeys(pmbDefectCellsReadOnly(snapshot.defectsDerived, snapshotDay)),
      );

      const remoteUpdatedAt = snapshot.updatedAt;
      if (remoteUpdatedAt && remoteUpdatedAt !== expectedUpdatedAtRef.current) {
        setExpectedUpdatedAt(remoteUpdatedAt);
        expectedUpdatedAtRef.current = remoteUpdatedAt;
      }
    },
    [submissionId, form, updateCounterFromSnapshot, applyServerOwnedSnapshot],
  );

  const fetchLiveSnapshot = useCallback(
    async (startedGeneration: number) => {
      const result = await getActiveManagementBoardLiveSnapshotAction(lineKey ?? null);
      if (!shouldApplyLiveSnapshot(startedGeneration, snapshotGenerationRef.current)) return;
      if (!result.success || !result.data) return;
      applyFetchedSnapshot(result.data);
    },
    [lineKey, applyFetchedSnapshot],
  );

  const refreshLiveSnapshot = useCallback(async () => {
    const generation = snapshotGenerationRef.current + 1;
    snapshotGenerationRef.current = generation;
    await fetchLiveSnapshot(generation);
  }, [fetchLiveSnapshot]);

  // Poll ACTIVE board so Pi Actual Qty appears without a full browser refresh.
  // Runs in Assembly view and edit UI modes (stayOnPageAfterSave).
  useEffect(() => {
    if (!stayOnPageAfterSave || boardReplacedNotice) return;

    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (cancelled || inFlight) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      const startedGeneration = snapshotGenerationRef.current;
      try {
        const result = await getActiveManagementBoardLiveSnapshotAction(lineKey ?? null);
        if (cancelled || !shouldApplyLiveSnapshot(startedGeneration, snapshotGenerationRef.current)) {
          return;
        }
        if (!result.success || !result.data) return;
        applyFetchedSnapshot(result.data);
      } finally {
        inFlight = false;
      }
    };

    void poll();
    const id = setInterval(() => {
      void poll();
    }, LIVE_POLL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    stayOnPageAfterSave,
    boardReplacedNotice,
    lineKey,
    applyFetchedSnapshot,
  ]);

  const mapToSubmissionValues = useCallback(
    (values: ManagementBoardFormValues) => {
      const getFieldId = (label: string) => {
        const id = fieldIdByLabel.get(label);
        if (!id) throw new Error(`Field not found: ${label}`);
        return id;
      };

      const serializeOptionalNumber = (value: number | "" | undefined) => {
        if (value === "" || value === undefined) return null;
        return value;
      };

      const serializeOptionalString = (value: string | undefined) => value || null;

      const submissionValues: { fieldId: string; value: string | number | boolean | null }[] =
        [];

      submissionValues.push(
        { fieldId: getFieldId(HEADER_FIELD_LABELS.date), value: values.date },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.lineNo), value: values.lineNo },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.cycleTime),
          value: serializeOptionalString(values.cycleTime),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.process), value: values.process },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partName), value: values.partName },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.targetEfficiency),
          value: serializeOptionalNumber(values.targetEfficiency),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.workerName1st),
          value: serializeOptionalString(values.workerName1st),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.workerName2nd),
          value: serializeOptionalString(values.workerName2nd),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partNo), value: values.partNo },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.targetDefect),
          value: serializeOptionalNumber(values.targetDefect),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.technician),
          value: serializeOptionalString(values.technician),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.model),
          value: serializeOptionalString(values.model),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.contractNo),
          value: serializeOptionalString(values.contractNo),
        },
      );

      const day = calcProductionDaySlotsClean(
        values.shift1Slots,
        values.shift2Slots,
      );
      const appendShiftSlots = (
        calculatedRows: SlotRowValues[],
        slotLabels: readonly string[],
      ) => {
        calculatedRows.forEach((slot, slotIndex) => {
          const slotLabel = slotLabels[slotIndex];
          for (const fieldKey of SLOT_FIELDS) {
            const formKey = SLOT_KEY_BY_FIELD[fieldKey];
            const val = slot[formKey];
            submissionValues.push({
              fieldId: getFieldId(getSlotFieldLabel(slotLabel, fieldKey)),
              value:
                typeof val === "number"
                  ? val
                  : val === ""
                    ? null
                    : (val as string) || null,
            });
          }
        });
      };

      appendShiftSlots(day.shift1 as SlotRowValues[], SHIFT_1_SLOTS);
      appendShiftSlots(day.shift2 as SlotRowValues[], SHIFT_2_SLOTS);

      submissionValues.push(
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.approvedBy),
          value: serializeOptionalString(values.approvedBy),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.endShiftNotes),
          value: serializeOptionalString(values.endShiftNotes),
        },
      );

      return submissionValues;
    },
    [fieldIdByLabel],
  );

  const handleSaveDraft = useCallback(() => {
    const values = form.getValues();
    try {
      localStorage.setItem(draftStorageKey(formId), JSON.stringify(values));
      toast.success("Draft saved locally");
    } catch {
      toast.error("Failed to save draft");
    }
  }, [form, formId]);

  const createSubmission = useCallback(
    async (values: ManagementBoardFormValues) => {
      const submissionValues = mapToSubmissionValues(values);
      const result = await createSubmissionAction({
        formVersionId,
        values: submissionValues,
      });

      if (!result.success) {
        toast.error(result.error ?? "Submission failed");
        return;
      }

      localStorage.removeItem(draftStorageKey(formId));
      markFormSubmittedInSession(formId);
      notifyAssemblyPacketRefresh();
      pendingCreateValuesRef.current = null;
      skipDuplicateCheckRef.current = false;
      setIsSuccess(true);
      toast.success(`${MANAGEMENT_BOARD_FORM_NAME} submitted successfully`);
    },
    [formId, formVersionId, mapToSubmissionValues],
  );

  const handleSubmit = form.handleSubmit(async (values) => {
    if (isViewMode) return;
    if (stayOnPageAfterSave && boardUiMode !== "edit") return;
    setIsSubmitting(true);
    try {
      const submissionValues = mapToSubmissionValues(values);

      if (isEditMode) {
        if (!submissionId) {
          toast.error("Missing submission id");
          return;
        }
        const status =
          (statusOverride as SubmissionStatus | undefined) ??
          (initialStatus as SubmissionStatus | undefined) ??
          SubmissionStatus.PENDING;
        const payload = buildPmbSavePayload(
          submissionValues,
          mapToSubmissionValues(editSnapshotRef.current ?? initialDefaults),
          serverOwnedFieldIds(fieldIdByLabel, serverOwnedSlotKeys(defectCellsReadOnly)),
          demoActualFieldIdsRef.current,
        );
        const result = await updateSubmissionAction(submissionId, formId, {
          status,
          ...(initialStatus ? { baseStatus: initialStatus as SubmissionStatus } : {}),
          values: payload.values,
          baseValues: payload.baseValues,
        });

        if (!result.success) {
          toast.error(result.error ?? "Update failed");
          return;
        }

        demoActualFieldIdsRef.current = new Set();

        if (result.data?.updatedAt) {
          const nextUpdatedAt = new Date(result.data.updatedAt).toISOString();
          setExpectedUpdatedAt(nextUpdatedAt);
          expectedUpdatedAtRef.current = nextUpdatedAt;
        }

        if (stayOnPageAfterSave) {
          const labelById = new Map(
            (result.data?.formVersion.fields ?? []).map((f) => [f.id, f.label]),
          );
          const savedByLabel: Record<string, string> = {};
          for (const v of result.data?.values ?? []) {
            const label = labelById.get(v.fieldId);
            if (label) savedByLabel[label] = v.value ?? "";
          }
          const savedValues =
            labelById.size > 0 ? hydrateManagementBoardValues(savedByLabel) : form.getValues();
          form.reset(savedValues);
          editSnapshotRef.current = structuredClone(savedValues);
          setBoardUiMode("view");
          const savedAt = new Date();
          setLastSavedAt(savedAt);
          setJustSaved(true);
          if (justSavedTimeoutRef.current) clearTimeout(justSavedTimeoutRef.current);
          justSavedTimeoutRef.current = setTimeout(() => setJustSaved(false), 2000);
          const savedLineKey = normalizeLineKey(savedValues.lineNo);
          if (!lineKeysMatch(savedLineKey, lineKey)) {
            onLineKeyChange?.(savedLineKey);
          }
          toast.success("Saved");
        } else {
          const savedLineKey = normalizeLineKey(values.lineNo);
          if (!lineKeysMatch(savedLineKey, lineKey)) {
            onLineKeyChange?.(savedLineKey);
          }
          toast.success("Record updated");
          router.push(backHref ?? `/records/${submissionId}`);
        }
        return;
      }

      if (!skipDuplicateCheckRef.current) {
        const productionDayKey = values.date.trim().slice(0, 10);
        const dupCheck = await findSameProductionDaySubmissionAction({
          formId,
          productionDayKey,
        });
        if (!dupCheck.success) {
          toast.warning(
            dupCheck.error ??
              "Unable to check for an existing record for this day. Please try again.",
          );
          return;
        }
        if (dupCheck.data) {
          pendingCreateValuesRef.current = values;
          setDuplicateSubmissionId(dupCheck.data.id);
          setDuplicateDialogOpen(true);
          return;
        }
      }
      skipDuplicateCheckRef.current = false;

      await createSubmission(values);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Submission failed");
    } finally {
      setIsSubmitting(false);
    }
  });

  const confirmSubmitAnother = useCallback(async () => {
    const values = pendingCreateValuesRef.current ?? form.getValues();
    skipDuplicateCheckRef.current = true;
    setDuplicateDialogOpen(false);
    setIsSubmitting(true);
    try {
      await createSubmission(values);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Submission failed");
    } finally {
      skipDuplicateCheckRef.current = false;
      setIsSubmitting(false);
    }
  }, [createSubmission, form]);

  const enterBoardEdit = useCallback(() => {
    if (!stayOnPageAfterSave) return;
    editSnapshotRef.current = structuredClone(form.getValues());
    setBoardUiMode("edit");
  }, [form, stayOnPageAfterSave]);

  const cancelBoardEdit = useCallback(() => {
    if (!stayOnPageAfterSave) return;
    const snapshot = editSnapshotRef.current;
    if (snapshot) {
      form.reset(snapshot);
    } else {
      form.reset(form.getValues());
    }
    demoActualFieldIdsRef.current = new Set();
    setBoardUiMode("view");
  }, [form, stayOnPageAfterSave]);

  /** Demo utility: fill Plan/Actual in local form state only (does not save). */
  const applyDemoQuantities = useCallback(() => {
    const values = form.getValues();
    const next = generateDemoQuantities({
      shift1Slots: values.shift1Slots.map((row) => ({ ...row })),
      shift2Slots: values.shift2Slots.map((row) => ({ ...row })),
      formDate: values.date,
    });
    demoActualFieldIdsRef.current = demoActualFieldIdsForSlots(
      next.generatedActualSlotLabels,
      fieldIdByLabel,
    );
    for (const shift of ["shift1Slots", "shift2Slots"] as const) {
      const rows = next[shift];
      rows.forEach((row, index) => {
        form.setValue(
          slotFieldPath(shift, index as SlotIndex, "planQty"),
          (row.planQty ?? "") as never,
          { shouldDirty: true, shouldValidate: true },
        );
        form.setValue(
          slotFieldPath(shift, index as SlotIndex, "actualQty"),
          (row.actualQty ?? "") as never,
          { shouldDirty: true, shouldValidate: true },
        );
      });
    }
  }, [form, fieldIdByLabel]);

  const resetForAnother = useCallback(() => {
    form.reset(buildDefaultValues());
    setIsSuccess(false);
  }, [form]);

  useEffect(() => {
    if (isHydratedMode) return;
    try {
      const saved = localStorage.getItem(draftStorageKey(formId));
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<ManagementBoardFormValues>;
      const defaults = buildDefaultValues();
      form.reset({
        ...defaults,
        ...parsed,
        date: parsed.date || defaults.date,
        shift1Slots: Array.from({ length: SLOT_COUNT }, (_, i) => ({
          ...emptySlotRow(),
          ...parsed.shift1Slots?.[i],
        })),
        shift2Slots: Array.from({ length: SLOT_COUNT }, (_, i) => ({
          ...emptySlotRow(),
          ...parsed.shift2Slots?.[i],
        })),
      });
    } catch {
      // ignore corrupt draft data
    }
  }, [form, formId, isHydratedMode]);

  // Auto-save draft so switching tabs/pages does not lose work.
  useEffect(() => {
    if (isHydratedMode) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const subscription = form.watch(() => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        try {
          localStorage.setItem(draftStorageKey(formId), JSON.stringify(form.getValues()));
        } catch {
          // ignore quota / private mode errors
        }
      }, 800);
    });

    return () => {
      subscription.unsubscribe();
      if (timeout) clearTimeout(timeout);
    };
  }, [form, formId, isHydratedMode]);

  useEffect(() => {
    return () => {
      if (justSavedTimeoutRef.current) clearTimeout(justSavedTimeoutRef.current);
    };
  }, []);

  const { isDirty } = useFormState({ control: form.control });

  const fieldsReadOnly =
    isViewMode || (stayOnPageAfterSave && boardUiMode === "view");

  const boardSaveStatus: BoardSaveStatus = useMemo(() => {
    if (!stayOnPageAfterSave) return { kind: "idle" };
    if (isSubmitting) return { kind: "saving" };
    if (boardUiMode === "edit" && isDirty) return { kind: "unsaved" };
    return { kind: "saved", at: lastSavedAt ?? undefined };
  }, [stayOnPageAfterSave, isSubmitting, boardUiMode, isDirty, lastSavedAt]);

  const saveButtonLabel = useMemo(() => {
    if (isSubmitting) {
      return isEditMode ? "Saving..." : "Submitting...";
    }
    if (isEditMode) {
      if (stayOnPageAfterSave) {
        if (justSaved) return "Saved";
        return "Save Changes";
      }
      return "Save Changes";
    }
    return "Submit";
  }, [isSubmitting, isEditMode, stayOnPageAfterSave, justSaved]);

  return {
    form,
    computedShift1,
    computedShift2,
    grandTotals,
    isSubmitting,
    isSuccess,
    isEditMode,
    isViewMode,
    fieldsReadOnly,
    boardUiMode,
    lockProductionDate,
    lockProductionLine,
    stayOnPageAfterSave,
    boardSaveStatus,
    counterStatus,
    defectsDerived: defectCellsReadOnly,
    boardReplacedNotice,
    saveButtonLabel,
    handleSubmit,
    handleSaveDraft,
    enterBoardEdit,
    cancelBoardEdit,
    applyDemoQuantities,
    resetForAnother,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
    refreshLiveSnapshot,
  };
}

export function differenceClass(value: number | "" | undefined): string {
  if (value === "" || value === undefined) return "text-gray-500 dark:text-gray-400";
  if (value > 0) return "text-green-600 dark:text-green-400";
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-gray-500 dark:text-gray-400";
}
