"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useFormState, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { getProductionDayKey } from "@mes/shared";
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
  calcShiftSlotsClean,
  sumGrandTotals,
  type GrandTotals,
} from "@/lib/management-board/slot-calculations";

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

const slotRowSchema = z.object({
  planQty: optionalNumber,
  planSum: optionalNumber,
  actualQty: optionalNumber,
  actualSum: optionalNumber,
  difference: optionalNumber,
  differenceSum: optionalNumber,
  defectiveQty: optionalNumber,
  reason: z.string().optional(),
  hotMelt: z.string().optional(),
});

const managementBoardSchema = z.object({
  date: z.string().min(1, "Date is required"),
  lineNo: z.string().min(1, "Line No. is required"),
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

export type ManagementBoardFormValues = z.infer<typeof managementBoardSchema>;
export type SlotRowValues = ManagementBoardFormValues["shift1Slots"][number];

const PI_OWNED_SLOT_KEYS: (keyof SlotRowValues)[] = [
  "actualQty",
  "actualSum",
  "difference",
  "differenceSum",
];

export type { DedicatedFormEditProps };

type UseManagementBoardProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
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

/** True when snapshot Pi-owned actuals differ from the values currently in the form. */
export function havePiOwnedActualsChanged(
  current: { shift1Slots: SlotRowValues[]; shift2Slots: SlotRowValues[] },
  incomingByLabel: Record<string, string>,
): boolean {
  const incoming = hydrateManagementBoardValues(incomingByLabel);
  const rowChanged = (left: SlotRowValues | undefined, right: SlotRowValues) =>
    PI_OWNED_SLOT_KEYS.some(
      (key) => !samePiOwnedValue(left?.[key], right[key]),
    );
  return (
    incoming.shift1Slots.some((row, i) => rowChanged(current.shift1Slots[i], row)) ||
    incoming.shift2Slots.some((row, i) => rowChanged(current.shift2Slots[i], row))
  );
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
}: UseManagementBoardProps) {
  const router = useRouter();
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
  const justSavedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editSnapshotRef = useRef<ManagementBoardFormValues | null>(null);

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

  const form = useForm<ManagementBoardFormValues>({
    resolver: zodResolver(managementBoardSchema) as Resolver<ManagementBoardFormValues>,
    defaultValues: initialDefaults,
  });

  const watchedShift1 = useWatch({ control: form.control, name: "shift1Slots" });
  const watchedShift2 = useWatch({ control: form.control, name: "shift2Slots" });

  const computedShift1 = useMemo(
    () =>
      calcShiftSlotsClean(
        (watchedShift1 ?? []).map((row) => row ?? emptySlotRow()),
      ) as SlotRowValues[],
    [watchedShift1],
  );

  const computedShift2 = useMemo(
    () =>
      calcShiftSlotsClean(
        (watchedShift2 ?? []).map((row) => row ?? emptySlotRow()),
      ) as SlotRowValues[],
    [watchedShift2],
  );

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

  const applyPiOwnedActualsFromLabels = useCallback(
    (byLabel: Record<string, string>) => {
      const hydrated = hydrateManagementBoardValues(byLabel);
      const applyShift = (shift: ShiftKey, rows: SlotRowValues[]) => {
        rows.forEach((row, index) => {
          const slotIndex = index as SlotIndex;
          for (const key of PI_OWNED_SLOT_KEYS) {
            form.resetField(slotFieldPath(shift, slotIndex, key), {
              defaultValue: row[key] as never,
            });
          }
        });
      };
      applyShift("shift1Slots", hydrated.shift1Slots);
      applyShift("shift2Slots", hydrated.shift2Slots);
    },
    [form],
  );

  const updateCounterFromSnapshot = useCallback(
    (snapshot: ActiveManagementBoardLiveSnapshot) => {
      const lastSeenAt = snapshot.device?.lastSeenAt ?? null;
      if (!snapshot.device) {
        setCounterStatus({
          deviceCode: null,
          lastSeenAt: null,
          label: "Production Counter: No device registered",
          detail: null,
        });
        return;
      }
      if (!lastSeenAt) {
        setCounterStatus({
          deviceCode: snapshot.device.deviceCode,
          lastSeenAt: null,
          label: "Production Counter: No recent counts",
          detail: snapshot.device.deviceCode,
        });
        return;
      }
      const timeLabel = new Date(lastSeenAt).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setCounterStatus({
        deviceCode: snapshot.device.deviceCode,
        lastSeenAt,
        label: "Production Counter: Last update",
        detail: timeLabel,
      });
    },
    [],
  );

  // Poll ACTIVE board so Pi Actual Qty appears without a full browser refresh.
  // Runs in Assembly view and edit UI modes (stayOnPageAfterSave).
  useEffect(() => {
    if (!stayOnPageAfterSave) return;

    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (cancelled || inFlight) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      try {
        const result = await getActiveManagementBoardLiveSnapshotAction();
        if (cancelled || !result.success || !result.data) return;
        const snapshot = result.data;
        updateCounterFromSnapshot(snapshot);

        const current = {
          shift1Slots: form.getValues("shift1Slots"),
          shift2Slots: form.getValues("shift2Slots"),
        };
        if (havePiOwnedActualsChanged(current, snapshot.valuesByLabel)) {
          applyPiOwnedActualsFromLabels(snapshot.valuesByLabel);
        }

        const remoteUpdatedAt = snapshot.updatedAt;
        if (remoteUpdatedAt && remoteUpdatedAt !== expectedUpdatedAtRef.current) {
          setExpectedUpdatedAt(remoteUpdatedAt);
          expectedUpdatedAtRef.current = remoteUpdatedAt;
        }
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
  }, [stayOnPageAfterSave, applyPiOwnedActualsFromLabels, updateCounterFromSnapshot, form]);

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

      const appendShiftSlots = (
        slots: SlotRowValues[],
        slotLabels: readonly string[],
      ) => {
        const calculatedRows = calcShiftSlotsClean(slots) as SlotRowValues[];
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

      appendShiftSlots(values.shift1Slots, SHIFT_1_SLOTS);
      appendShiftSlots(values.shift2Slots, SHIFT_2_SLOTS);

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
        const result = await updateSubmissionAction(submissionId, formId, {
          status,
          values: submissionValues,
          ...(expectedUpdatedAt
            ? { expectedUpdatedAt }
            : {}),
        });

        if (!result.success) {
          toast.error(result.error ?? "Update failed");
          return;
        }

        if (result.data?.updatedAt) {
          const nextUpdatedAt = new Date(result.data.updatedAt).toISOString();
          setExpectedUpdatedAt(nextUpdatedAt);
          expectedUpdatedAtRef.current = nextUpdatedAt;
        }

        if (stayOnPageAfterSave) {
          const savedValues = form.getValues();
          form.reset(savedValues);
          editSnapshotRef.current = structuredClone(savedValues);
          setBoardUiMode("view");
          const savedAt = new Date();
          setLastSavedAt(savedAt);
          setJustSaved(true);
          if (justSavedTimeoutRef.current) clearTimeout(justSavedTimeoutRef.current);
          justSavedTimeoutRef.current = setTimeout(() => setJustSaved(false), 2000);
          toast.success("Saved");
        } else {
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
    setBoardUiMode("view");
  }, [form, stayOnPageAfterSave]);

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
    stayOnPageAfterSave,
    boardSaveStatus,
    counterStatus,
    saveButtonLabel,
    handleSubmit,
    handleSaveDraft,
    enterBoardEdit,
    cancelBoardEdit,
    resetForAnother,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
  };
}

export function differenceClass(value: number | "" | undefined): string {
  if (value === "" || value === undefined) return "text-gray-500 dark:text-gray-400";
  if (value > 0) return "text-green-600 dark:text-green-400";
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-gray-500 dark:text-gray-400";
}
