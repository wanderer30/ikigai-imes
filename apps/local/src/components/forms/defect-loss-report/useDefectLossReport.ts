"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { getProductionDayKey } from "@mes/shared";
import { SubmissionStatus } from "@prisma/client";
import { findSameProductionDaySubmissionAction } from "@/lib/actions/assembly-packet.actions";
import { submitDefectReportAction } from "@/lib/actions/defect-report.actions";
import {
  createSubmissionAction,
  updateSubmissionAction,
} from "@/lib/actions/submission.actions";
import { formatLineLabel, slotMoveConfirmation } from "@/lib/assembly/shared-records";
import {
  clearPendingDefectEvent,
  defectLossDraftStorageKey,
  formatReportedAt,
  writePendingDefectEvent,
  type PendingDefectEvent,
} from "@/components/forms/defect-loss-report/pending-defect-event";
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import { notifyAssemblyPacketRefresh } from "@/lib/utils/assembly-packet-refresh";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import type { FormFieldRef } from "@/lib/utils/dedicated-form-helpers";
import {
  defectLossReportSchema,
  parsePastedDefectRows,
  type DefectLossReportFormValues,
  type DefectRowValues,
} from "@/components/forms/defect-loss-report/defect-loss-report-schema";
import {
  WHOLE_QUANTITY_MESSAGE,
  readLiveQuantity,
  sumLiveQuantities,
} from "@/lib/quantities/whole-quantity";
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DLR_V2_FIELD_LABELS,
  FG_ROWS,
  HEADER_FIELD_LABELS,
  IP_PARTS_DEFECT_CODES,
  IP_ROWS,
  SHIFT_OPTIONS,
  fgFieldLabel,
  ipFieldLabel,
} from "@/lib/constants/defect-loss-report";

export type { DefectLossReportFormValues, DefectRowValues, FormFieldRef };

export type DefectEventSubmitted = { status: "created" | "exists"; submissionId: string };

export type DefectEventProps = {
  /** DLR v2: the Report Defect click being filled in (create mode only). */
  eventCapture?: PendingDefectEvent | null;
  onEventSubmitted?: (result: DefectEventSubmitted) => void;
  /** Edit mode: stay in place after saving instead of navigating to Records. */
  onSaved?: () => void;
};

type UseDefectLossReportProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  prefillValues?: Record<string, string>;
} & DedicatedFormEditProps &
  DefectEventProps;

export type CapturedDefectInfo = { reportedAt: string; slotLabel: string };

export const ZERO_DEFECT_MESSAGE = "Enter at least one FG or IP defect quantity greater than 0.";

function emptyDefectRow(): DefectRowValues {
  return {
    defectCodeName: "",
    processName: "",
    operatorInspector: "",
    defectQty: "",
    total: "",
  };
}

function getDefaultProductionDateString(): string {
  return getProductionDayKey();
}

function buildDefaultIpRows(): DefectRowValues[] {
  return Array.from({ length: IP_ROWS }, (_, index) => ({
    ...emptyDefectRow(),
    defectCodeName: IP_PARTS_DEFECT_CODES[index] ?? "",
  }));
}

function buildDefaultValues(): DefectLossReportFormValues {
  const today = getDefaultProductionDateString();
  return {
    controlNo: "",
    datePrepared: today,
    partName: "",
    model: "",
    partNumber: "",
    lineNo: "",
    productionDate: today,
    shift: "",
    fgRows: Array.from({ length: FG_ROWS }, () => emptyDefectRow()),
    ipRows: buildDefaultIpRows(),
    fgOverallTotal: "",
    ipOverallTotal: "",
    preparedBy: "",
    preparedByDate: today,
    checkedBy: "",
    checkedByDate: today,
    reportReceivedBy: "",
    reportReceivedByDate: "",
  };
}

const draftStorageKey = defectLossDraftStorageKey;

type SavedDraft = Partial<DefectLossReportFormValues> & { contractNo?: string };

function mergeSavedDraft(
  defaults: DefectLossReportFormValues,
  parsed: SavedDraft,
): DefectLossReportFormValues {
  return {
    ...defaults,
    ...parsed,
    controlNo: parsed.controlNo ?? parsed.contractNo ?? defaults.controlNo,
    productionDate: parsed.productionDate || defaults.productionDate,
    datePrepared: parsed.datePrepared || defaults.datePrepared,
    fgRows: Array.from({ length: FG_ROWS }, (_, i) => ({
      ...emptyDefectRow(),
      ...parsed.fgRows?.[i],
    })),
    ipRows: Array.from({ length: IP_ROWS }, (_, i) => ({
      ...buildDefaultIpRows()[i],
      ...parsed.ipRows?.[i],
    })),
  };
}

/** Captured header fields always come from the server capture, never from the draft or prefill. */
function applyCaptureToValues(
  values: DefectLossReportFormValues,
  capture: PendingDefectEvent["capture"],
): DefectLossReportFormValues {
  return {
    ...values,
    productionDate: capture.productionDayKey,
    shift: capture.shift,
    lineNo: formatLineLabel(capture.lineKey),
  };
}

/**
 * Same rule as the server (`recalculateDefectTotals`): Total is always the Defect Qty.
 * Blank while the Defect Qty is blank or not a whole number.
 */
function calcRowsWithTotals(rows: DefectRowValues[]): DefectRowValues[] {
  return rows.map((row) => {
    const qty = readLiveQuantity(row.defectQty);
    return { ...row, total: typeof qty === "number" ? qty : "" };
  });
}

/** Overall Total: blank while any Defect Qty in the table is not a whole number. */
function sumRowTotals(rows: DefectRowValues[]): number | "" {
  return sumLiveQuantities(rows.map((row) => row.defectQty));
}

type RowKey = "fgRows" | "ipRows";
type RowIndex = number;

export function defectRowFieldPath(
  section: RowKey,
  index: RowIndex,
  key: keyof DefectRowValues,
): `${RowKey}.${RowIndex}.${keyof DefectRowValues & string}` {
  return `${section}.${index}.${String(key)}` as `${RowKey}.${RowIndex}.${keyof DefectRowValues & string}`;
}

function applyPrefillToDefaults(
  defaults: DefectLossReportFormValues,
  prefill: Record<string, string>,
): DefectLossReportFormValues {
  const headerMap: Record<string, keyof DefectLossReportFormValues> = {
    [HEADER_FIELD_LABELS.controlNo]: "controlNo",
    "Contract No.": "controlNo",
    [HEADER_FIELD_LABELS.datePrepared]: "datePrepared",
    [HEADER_FIELD_LABELS.partName]: "partName",
    [HEADER_FIELD_LABELS.model]: "model",
    [HEADER_FIELD_LABELS.partNumber]: "partNumber",
    [HEADER_FIELD_LABELS.lineNo]: "lineNo",
    [HEADER_FIELD_LABELS.productionDate]: "productionDate",
    [HEADER_FIELD_LABELS.shift]: "shift",
  };

  const next = { ...defaults };
  for (const [label, value] of Object.entries(prefill)) {
    const key = headerMap[label];
    if (key) {
      (next as Record<string, unknown>)[key] = value;
    }
  }
  return next;
}

function parseOptionalNumber(raw: string | undefined): number | "" {
  if (raw === undefined || raw === "") return "";
  const num = Number(raw);
  return Number.isNaN(num) ? "" : num;
}

/** Reverse of mapToSubmissionValues: label → form defaults. */
export function hydrateDefectLossReportValues(
  byLabel: Record<string, string>,
): DefectLossReportFormValues {
  const defaults = buildDefaultValues();
  const get = (label: string, fallbacks: string[] = []) => {
    for (const candidate of [label, ...fallbacks]) {
      if (byLabel[candidate] !== undefined) return byLabel[candidate];
    }
    return undefined;
  };

  const hydrateRows = (
    rowCount: number,
    labelFn: typeof fgFieldLabel,
    baseRows: DefectRowValues[],
  ): DefectRowValues[] =>
    Array.from({ length: rowCount }, (_, i) => {
      const n = i + 1;
      const base = baseRows[i] ?? emptyDefectRow();
      return {
        defectCodeName: get(labelFn(n, "defectCodeName")) ?? base.defectCodeName,
        processName: get(labelFn(n, "processName")) ?? base.processName,
        operatorInspector:
          get(labelFn(n, "operatorInspector")) ?? base.operatorInspector,
        defectQty: parseOptionalNumber(get(labelFn(n, "defectQty"))),
        total: parseOptionalNumber(get(labelFn(n, "total"))),
      };
    });

  return {
    ...defaults,
    controlNo: get(HEADER_FIELD_LABELS.controlNo, ["Contract No."]) ?? defaults.controlNo,
    datePrepared: get(HEADER_FIELD_LABELS.datePrepared) || defaults.datePrepared,
    partName: get(HEADER_FIELD_LABELS.partName) ?? defaults.partName,
    model: get(HEADER_FIELD_LABELS.model) ?? defaults.model,
    partNumber: get(HEADER_FIELD_LABELS.partNumber) ?? defaults.partNumber,
    lineNo: get(HEADER_FIELD_LABELS.lineNo) ?? defaults.lineNo,
    productionDate: get(HEADER_FIELD_LABELS.productionDate) || defaults.productionDate,
    shift: get(HEADER_FIELD_LABELS.shift) ?? defaults.shift,
    fgRows: hydrateRows(
      FG_ROWS,
      fgFieldLabel,
      Array.from({ length: FG_ROWS }, () => emptyDefectRow()),
    ),
    ipRows: hydrateRows(IP_ROWS, ipFieldLabel, buildDefaultIpRows()),
    fgOverallTotal: parseOptionalNumber(get(HEADER_FIELD_LABELS.fgOverallTotal)),
    ipOverallTotal: parseOptionalNumber(get(HEADER_FIELD_LABELS.ipOverallTotal)),
    preparedBy: get(HEADER_FIELD_LABELS.preparedBy) ?? defaults.preparedBy,
    preparedByDate: get(HEADER_FIELD_LABELS.preparedByDate) ?? defaults.preparedByDate,
    checkedBy: get(HEADER_FIELD_LABELS.checkedBy) ?? defaults.checkedBy,
    checkedByDate: get(HEADER_FIELD_LABELS.checkedByDate) ?? defaults.checkedByDate,
    reportReceivedBy:
      get(HEADER_FIELD_LABELS.reportReceivedBy) ?? defaults.reportReceivedBy,
    reportReceivedByDate:
      get(HEADER_FIELD_LABELS.reportReceivedByDate) ?? defaults.reportReceivedByDate,
  };
}

export function useDefectLossReport({
  formId,
  formVersionId,
  fields,
  prefillValues,
  mode = "create",
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
  expectedUpdatedAt,
  eventCapture = null,
  onEventSubmitted,
  onSaved,
}: UseDefectLossReportProps) {
  const router = useRouter();
  const isEditMode = mode === "edit";
  const isViewMode = mode === "view";
  const isHydratedMode = isEditMode || isViewMode;
  const isEventMode = !isHydratedMode && Boolean(eventCapture);
  const eventSubmittedRef = useRef(false);
  const capturedInfo = useMemo<CapturedDefectInfo | null>(() => {
    if (isEventMode && eventCapture) {
      return {
        reportedAt: formatReportedAt(eventCapture.capture.reportedAt),
        slotLabel: eventCapture.capture.slotLabel,
      };
    }
    const reportedAt = isHydratedMode
      ? initialValuesByLabel?.[DLR_V2_FIELD_LABELS.reportedAt]
      : undefined;
    if (!reportedAt) return null;
    return {
      reportedAt: formatReportedAt(reportedAt),
      slotLabel: initialValuesByLabel?.[DLR_V2_FIELD_LABELS.pmbSlot] ?? "",
    };
  }, [isEventMode, eventCapture, isHydratedMode, initialValuesByLabel]);
  const capturedLocked = capturedInfo !== null;
  const [destinationSlot, setDestinationSlot] = useState(
    () => initialValuesByLabel?.[DLR_V2_FIELD_LABELS.pmbSlot] ?? "",
  );
  const [slotMoveOpen, setSlotMoveOpen] = useState(false);
  const slotMoveConfirmedRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateSubmissionId, setDuplicateSubmissionId] = useState<string | null>(
    null,
  );
  const skipDuplicateCheckRef = useRef(false);
  const pendingCreateValuesRef = useRef<DefectLossReportFormValues | null>(null);
  const [prefillApplied, setPrefillApplied] = useState(
    () =>
      !isHydratedMode && Boolean(prefillValues && Object.keys(prefillValues).length > 0),
  );
  const prefillMounted = useRef(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const initialDefaults = useMemo(() => {
    if (isHydratedMode) {
      return hydrateDefectLossReportValues(initialValuesByLabel ?? {});
    }
    let defaults = buildDefaultValues();
    if (isEventMode && eventCapture) {
      defaults = { ...defaults, datePrepared: eventCapture.capture.productionDayKey };
    }
    if (prefillValues && Object.keys(prefillValues).length > 0) {
      defaults = applyPrefillToDefaults(defaults, prefillValues);
    }
    if (isEventMode && eventCapture) {
      const draft = (eventCapture.values ?? {}) as SavedDraft;
      return applyCaptureToValues(mergeSavedDraft(defaults, draft), eventCapture.capture);
    }
    return defaults;
  }, [isHydratedMode, initialValuesByLabel, prefillValues, isEventMode, eventCapture]);

  const form = useForm<DefectLossReportFormValues>({
    resolver: zodResolver(defectLossReportSchema) as Resolver<DefectLossReportFormValues>,
    defaultValues: initialDefaults,
  });

  const watchedFgRows = useWatch({ control: form.control, name: "fgRows" });
  const watchedIpRows = useWatch({ control: form.control, name: "ipRows" });

  const computedFgRows = useMemo(
    () => calcRowsWithTotals((watchedFgRows ?? []).map((r) => r ?? emptyDefectRow())),
    [watchedFgRows],
  );

  const computedIpRows = useMemo(
    () => calcRowsWithTotals((watchedIpRows ?? []).map((r) => r ?? emptyDefectRow())),
    [watchedIpRows],
  );

  const fgOverallTotal = useMemo(() => sumRowTotals(computedFgRows), [computedFgRows]);
  const ipOverallTotal = useMemo(() => sumRowTotals(computedIpRows), [computedIpRows]);

  useEffect(() => {
    computedFgRows.forEach((row, index) => {
      const current = form.getValues(`fgRows.${index}.total`);
      if (current !== row.total) {
        form.setValue(`fgRows.${index}.total`, row.total, { shouldDirty: false });
      }
    });
  }, [computedFgRows, form]);

  useEffect(() => {
    computedIpRows.forEach((row, index) => {
      const current = form.getValues(`ipRows.${index}.total`);
      if (current !== row.total) {
        form.setValue(`ipRows.${index}.total`, row.total, { shouldDirty: false });
      }
    });
  }, [computedIpRows, form]);

  useEffect(() => {
    const currentFg = form.getValues("fgOverallTotal");
    const currentIp = form.getValues("ipOverallTotal");
    if (currentFg !== fgOverallTotal) {
      form.setValue("fgOverallTotal", fgOverallTotal || "", { shouldDirty: false });
    }
    if (currentIp !== ipOverallTotal) {
      form.setValue("ipOverallTotal", ipOverallTotal || "", { shouldDirty: false });
    }
  }, [fgOverallTotal, ipOverallTotal, form]);

  const mapToSubmissionValues = useCallback(
    (values: DefectLossReportFormValues) => {
      const resolveFieldId = (label: string, fallbacks: string[] = []) => {
        for (const candidate of [label, ...fallbacks]) {
          const id = fieldIdByLabel.get(candidate);
          if (id) return id;
        }
        throw new Error(`Field not found: ${label}`);
      };

      const getFieldId = (label: string, fallbacks: string[] = []) =>
        resolveFieldId(label, fallbacks);

      const serializeOptionalNumber = (value: number | "" | undefined) => {
        if (value === "" || value === undefined) return null;
        return value;
      };

      const serializeOptionalString = (value: string | undefined) => value || null;

      const submissionValues: { fieldId: string; value: string | number | boolean | null }[] =
        [];

      submissionValues.push(
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.controlNo, ["Contract No."]),
          value: serializeOptionalString(values.controlNo),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.datePrepared), value: values.datePrepared },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partName), value: values.partName ?? "" },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.model),
          value: serializeOptionalString(values.model),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partNumber), value: values.partNumber ?? "" },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.lineNo), value: values.lineNo ?? "" },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.productionDate),
          value: values.productionDate,
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.shift), value: values.shift },
      );

      const appendRows = (
        rows: DefectRowValues[],
        rowCount: number,
        labelFn: typeof fgFieldLabel,
      ) => {
        const calculated = calcRowsWithTotals(rows);
        for (let i = 0; i < rowCount; i++) {
          const row = calculated[i] ?? emptyDefectRow();
          const n = i + 1;
          submissionValues.push(
            {
              fieldId: getFieldId(labelFn(n, "defectCodeName")),
              value: serializeOptionalString(row.defectCodeName),
            },
            {
              fieldId: getFieldId(labelFn(n, "processName")),
              value: serializeOptionalString(row.processName),
            },
            {
              fieldId: getFieldId(labelFn(n, "operatorInspector")),
              value: serializeOptionalString(row.operatorInspector),
            },
            {
              fieldId: getFieldId(labelFn(n, "defectQty")),
              value: serializeOptionalNumber(row.defectQty),
            },
            {
              fieldId: getFieldId(labelFn(n, "total")),
              value: serializeOptionalNumber(row.total),
            },
          );
        }
      };

      appendRows(values.fgRows, FG_ROWS, fgFieldLabel);
      submissionValues.push({
        fieldId: getFieldId(HEADER_FIELD_LABELS.fgOverallTotal),
        value: serializeOptionalNumber(values.fgOverallTotal),
      });

      appendRows(values.ipRows, IP_ROWS, ipFieldLabel);
      submissionValues.push({
        fieldId: getFieldId(HEADER_FIELD_LABELS.ipOverallTotal),
        value: serializeOptionalNumber(values.ipOverallTotal),
      });

      submissionValues.push(
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.preparedBy),
          value: serializeOptionalString(values.preparedBy),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.preparedByDate),
          value: serializeOptionalString(values.preparedByDate),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.checkedBy),
          value: serializeOptionalString(values.checkedBy),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.checkedByDate),
          value: serializeOptionalString(values.checkedByDate),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.reportReceivedBy),
          value: serializeOptionalString(values.reportReceivedBy),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.reportReceivedByDate),
          value: serializeOptionalString(values.reportReceivedByDate),
        },
      );

      return submissionValues;
    },
    [fieldIdByLabel],
  );

  const persistEventDraft = useCallback((): boolean => {
    if (!eventCapture || eventSubmittedRef.current) return true;
    return writePendingDefectEvent(formId, {
      capture: eventCapture.capture,
      captureToken: eventCapture.captureToken,
      values: form.getValues(),
    });
  }, [eventCapture, form, formId]);

  const handleSaveDraft = useCallback(() => {
    if (isEventMode) {
      if (persistEventDraft()) toast.success("Draft saved locally");
      else toast.error("Failed to save draft");
      return;
    }
    const values = form.getValues();
    try {
      localStorage.setItem(draftStorageKey(formId), JSON.stringify(values));
      toast.success("Draft saved locally");
    } catch {
      toast.error("Failed to save draft");
    }
  }, [form, formId, isEventMode, persistEventDraft]);

  const submitEvent = useCallback(
    async (values: DefectLossReportFormValues) => {
      if (!eventCapture) return;
      const defectTotal = sumLiveQuantities([
        sumRowTotals(values.fgRows),
        sumRowTotals(values.ipRows),
      ]);
      if (defectTotal === "" || defectTotal <= 0) {
        toast.error(ZERO_DEFECT_MESSAGE);
        return;
      }

      const labelById = new Map(fields.map((field) => [field.id, field.label]));
      const valuesByLabel: Record<string, string> = {};
      for (const entry of mapToSubmissionValues(values)) {
        const label = labelById.get(entry.fieldId);
        if (!label) continue;
        valuesByLabel[label] =
          entry.value === null || entry.value === undefined ? "" : String(entry.value);
      }

      persistEventDraft();
      const result = await submitDefectReportAction({
        capture: eventCapture.capture,
        captureToken: eventCapture.captureToken,
        valuesByLabel,
      });
      if (!result.success) {
        toast.error(result.error ?? "Submission failed");
        return;
      }

      eventSubmittedRef.current = true;
      clearPendingDefectEvent(formId);
      markFormSubmittedInSession(formId);
      notifyAssemblyPacketRefresh();
      toast.success(
        result.data.status === "exists"
          ? "Already submitted. This defect report was saved earlier."
          : `${DEFECT_LOSS_REPORT_FORM_NAME} submitted`,
      );
      onEventSubmitted?.({ status: result.data.status, submissionId: result.data.submissionId });
    },
    [eventCapture, fields, formId, mapToSubmissionValues, onEventSubmitted, persistEventDraft],
  );

  const createSubmission = useCallback(
    async (values: DefectLossReportFormValues) => {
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
      toast.success(`${DEFECT_LOSS_REPORT_FORM_NAME} submitted successfully`);
    },
    [formId, formVersionId, mapToSubmissionValues],
  );

  const handleSubmit = form.handleSubmit(async (values) => {
    if (isViewMode) return;
    const originalSlot = capturedInfo?.slotLabel ?? "";
    const slotMove =
      isEditMode && capturedInfo !== null && destinationSlot.trim() !== originalSlot;
    if (slotMove && !slotMoveConfirmedRef.current) {
      setSlotMoveOpen(true);
      return;
    }
    const applySlotMove = slotMoveConfirmedRef.current;
    slotMoveConfirmedRef.current = false;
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
          ...(initialStatus ? { baseStatus: initialStatus as SubmissionStatus } : {}),
          values: submissionValues,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
          ...(applySlotMove ? { destinationSlot: destinationSlot.trim() } : {}),
        });

        if (!result.success) {
          toast.error(result.error ?? "Update failed");
          return;
        }

        toast.success("Record updated");
        if (onSaved) {
          onSaved();
        } else {
          router.push(backHref ?? `/records/${submissionId}`);
        }
        return;
      }

      if (isEventMode) {
        await submitEvent(values);
        return;
      }

      if (!skipDuplicateCheckRef.current) {
        const productionDayKey = values.productionDate.trim().slice(0, 10);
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

  const resetForAnother = useCallback(() => {
    form.reset(buildDefaultValues());
    setIsSuccess(false);
    setPrefillApplied(false);
  }, [form]);

  useEffect(() => {
    if (isHydratedMode || isEventMode) return;
    if (prefillMounted.current) return;
    prefillMounted.current = true;

    const defaults = buildDefaultValues();

    try {
      const saved = localStorage.getItem(draftStorageKey(formId));
      if (saved) {
        form.reset(mergeSavedDraft(defaults, JSON.parse(saved) as SavedDraft));
        return;
      }
    } catch {
      // ignore corrupt draft
    }

    if (prefillValues && Object.keys(prefillValues).length > 0) {
      form.reset(applyPrefillToDefaults(defaults, prefillValues));
      setPrefillApplied(true);
    }
  }, [form, formId, prefillValues, isHydratedMode, isEventMode]);

  // Auto-save draft so switching tabs/pages does not lose work.
  useEffect(() => {
    if (isHydratedMode) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const subscription = form.watch(() => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (isEventMode) {
          persistEventDraft();
          return;
        }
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
  }, [form, formId, isHydratedMode, isEventMode, persistEventDraft]);

  const handlePasteIpRowsFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      const { rows, rejectedQtyRows } = parsePastedDefectRows(text, IP_ROWS);
      if (rows.length === 0) {
        toast.error("Clipboard is empty");
        return;
      }

      rows.forEach((row, index) => {
        if (row.defectCodeName) {
          form.setValue(`ipRows.${index}.defectCodeName`, row.defectCodeName, {
            shouldDirty: true,
          });
        }
        if (row.processName) {
          form.setValue(`ipRows.${index}.processName`, row.processName, { shouldDirty: true });
        }
        if (row.operatorInspector) {
          form.setValue(`ipRows.${index}.operatorInspector`, row.operatorInspector, {
            shouldDirty: true,
          });
        }
        if (row.defectQty !== undefined) {
          form.setValue(`ipRows.${index}.defectQty`, row.defectQty, { shouldDirty: true });
        }
      });

      toast.success(`Pasted ${rows.length} row(s) into In-Process Parts`);
      if (rejectedQtyRows.length > 0) {
        toast.warning(
          `Defect Qty not pasted for row(s) ${rejectedQtyRows.join(", ")}: ${WHOLE_QUANTITY_MESSAGE.toLowerCase()}.`,
        );
      }
    } catch {
      toast.error("Could not paste from clipboard");
    }
  }, [form]);

  const slotMoveMessage = capturedInfo
    ? slotMoveConfirmation(capturedInfo.slotLabel, destinationSlot.trim()).message
    : "";

  const confirmSlotMove = useCallback(() => {
    slotMoveConfirmedRef.current = true;
    setSlotMoveOpen(false);
    void handleSubmit();
  }, [handleSubmit]);

  return {
    form,
    computedFgRows,
    computedIpRows,
    fgOverallTotal,
    ipOverallTotal,
    isSubmitting,
    isSuccess,
    isEditMode,
    isViewMode,
    isEventMode,
    capturedLocked,
    capturedInfo,
    destinationSlot,
    setDestinationSlot,
    slotMoveOpen,
    setSlotMoveOpen,
    slotMoveMessage,
    confirmSlotMove,
    prefillApplied,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
    shiftOptions: SHIFT_OPTIONS,
    handlePasteIpRowsFromClipboard,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
  };
}
