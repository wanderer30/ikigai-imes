"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import {
  FG_ROWS,
  HEADER_FIELD_LABELS,
  IP_PARTS_DEFECT_CODES,
  IP_ROWS,
  SHIFT_OPTIONS,
  fgFieldLabel,
  ipFieldLabel,
} from "@/lib/constants/defect-loss-report";

const preprocessOptionalNumber = (val: unknown) => {
  if (val === "" || val === null || val === undefined) return "";
  const num = Number(val);
  return Number.isNaN(num) ? "" : num;
};

const optionalNumber = z.preprocess(
  preprocessOptionalNumber,
  z.union([z.number().min(0, "Value cannot be negative"), z.literal("")]).optional(),
);

const defectRowSchema = z.object({
  defectCodeName: z.string().optional(),
  processName: z.string().optional(),
  operatorInspector: z.string().optional(),
  defectQty: optionalNumber,
  total: optionalNumber,
});

const defectLossReportSchema = z.object({
  controlNo: z.string().optional(),
  datePrepared: z.string().min(1, "Date Prepared is required"),
  partName: z.string().min(1, "Part Name is required"),
  model: z.string().optional(),
  partNumber: z.string().min(1, "Part Number is required"),
  lineNo: z.string().min(1, "Line No. is required"),
  productionDate: z.string().min(1, "Production Date is required"),
  shift: z.string().min(1, "Shift is required"),
  fgRows: z.array(defectRowSchema).length(FG_ROWS),
  ipRows: z.array(defectRowSchema).length(IP_ROWS),
  fgOverallTotal: optionalNumber,
  ipOverallTotal: optionalNumber,
  preparedBy: z.string().optional(),
  preparedByDate: z.string().optional(),
  checkedBy: z.string().optional(),
  checkedByDate: z.string().optional(),
  reportReceivedBy: z.string().optional(),
  reportReceivedByDate: z.string().optional(),
});

export type DefectLossReportFormValues = z.infer<typeof defectLossReportSchema>;
export type DefectRowValues = DefectLossReportFormValues["fgRows"][number];

export type FormFieldRef = {
  id: string;
  label: string;
};

type UseDefectLossReportProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  prefillValues?: Record<string, string>;
};

function emptyDefectRow(): DefectRowValues {
  return {
    defectCodeName: "",
    processName: "",
    operatorInspector: "",
    defectQty: "",
    total: "",
  };
}

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildDefaultIpRows(): DefectRowValues[] {
  return Array.from({ length: IP_ROWS }, (_, index) => ({
    ...emptyDefectRow(),
    defectCodeName: IP_PARTS_DEFECT_CODES[index] ?? "",
  }));
}

function buildDefaultValues(): DefectLossReportFormValues {
  const today = getTodayDateString();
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

function draftStorageKey(formId: string) {
  return `defect-loss-draft-${formId}`;
}

function toNumber(value: number | string | "" | undefined): number {
  if (value === "" || value === undefined) return 0;
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
}

function rowEffectiveTotal(row: DefectRowValues): number {
  if (row.total !== "" && row.total !== undefined) return toNumber(row.total);
  return toNumber(row.defectQty);
}

function calcRowsWithTotals(rows: DefectRowValues[]): DefectRowValues[] {
  return rows.map((row) => {
    const defectQty = row.defectQty;
    const hasDefect = defectQty !== "" && defectQty !== undefined;
    const total =
      row.total !== "" && row.total !== undefined
        ? row.total
        : hasDefect
          ? defectQty
          : "";
    return { ...row, total };
  });
}

function sumRowTotals(rows: DefectRowValues[]): number {
  return rows.reduce((sum, row) => sum + rowEffectiveTotal(row), 0);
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

export function useDefectLossReport({
  formId,
  formVersionId,
  fields,
  prefillValues,
}: UseDefectLossReportProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [prefillApplied, setPrefillApplied] = useState(
    () => Boolean(prefillValues && Object.keys(prefillValues).length > 0),
  );
  const prefillMounted = useRef(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const initialDefaults = useMemo(() => {
    const defaults = buildDefaultValues();
    if (prefillValues && Object.keys(prefillValues).length > 0) {
      return applyPrefillToDefaults(defaults, prefillValues);
    }
    return defaults;
  }, [prefillValues]);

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
        form.setValue(`fgRows.${index}.total`, row.total, { shouldDirty: true });
      }
    });
  }, [computedFgRows, form]);

  useEffect(() => {
    computedIpRows.forEach((row, index) => {
      const current = form.getValues(`ipRows.${index}.total`);
      if (current !== row.total) {
        form.setValue(`ipRows.${index}.total`, row.total, { shouldDirty: true });
      }
    });
  }, [computedIpRows, form]);

  useEffect(() => {
    const currentFg = form.getValues("fgOverallTotal");
    const currentIp = form.getValues("ipOverallTotal");
    if (currentFg !== fgOverallTotal) {
      form.setValue("fgOverallTotal", fgOverallTotal || "", { shouldDirty: true });
    }
    if (currentIp !== ipOverallTotal) {
      form.setValue("ipOverallTotal", ipOverallTotal || "", { shouldDirty: true });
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
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partName), value: values.partName },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.model),
          value: serializeOptionalString(values.model),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partNumber), value: values.partNumber },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.lineNo), value: values.lineNo },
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

  const handleSaveDraft = useCallback(() => {
    const values = form.getValues();
    try {
      localStorage.setItem(draftStorageKey(formId), JSON.stringify(values));
      toast.success("Draft saved locally");
    } catch {
      toast.error("Failed to save draft");
    }
  }, [form, formId]);

  const handleSubmit = form.handleSubmit(async (values) => {
    setIsSubmitting(true);
    try {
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
      setIsSuccess(true);
      toast.success("Production Daily Defect Loss Report submitted successfully");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Submission failed");
    } finally {
      setIsSubmitting(false);
    }
  });

  const resetForAnother = useCallback(() => {
    form.reset(buildDefaultValues());
    setIsSuccess(false);
    setPrefillApplied(false);
  }, [form]);

  useEffect(() => {
    if (prefillMounted.current) return;
    prefillMounted.current = true;

    const defaults = buildDefaultValues();

    try {
      const saved = localStorage.getItem(draftStorageKey(formId));
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DefectLossReportFormValues> & {
          contractNo?: string;
        };
        form.reset({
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
        });
        return;
      }
    } catch {
      // ignore corrupt draft
    }

    if (prefillValues && Object.keys(prefillValues).length > 0) {
      form.reset(applyPrefillToDefaults(defaults, prefillValues));
      setPrefillApplied(true);
    }
  }, [form, formId, prefillValues]);

  // Auto-save draft so switching tabs/pages does not lose work.
  useEffect(() => {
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
  }, [form, formId]);

  const handlePasteIpRowsFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
      if (lines.length === 0) {
        toast.error("Clipboard is empty");
        return;
      }

      lines.slice(0, IP_ROWS).forEach((line, index) => {
        const cols = line.split("\t").map((c) => c.trim());
        const [defectCodeName, processName, operatorInspector, defectQty] = cols;
        if (defectCodeName) {
          form.setValue(`ipRows.${index}.defectCodeName`, defectCodeName, {
            shouldDirty: true,
          });
        }
        if (processName) {
          form.setValue(`ipRows.${index}.processName`, processName, { shouldDirty: true });
        }
        if (operatorInspector) {
          form.setValue(`ipRows.${index}.operatorInspector`, operatorInspector, {
            shouldDirty: true,
          });
        }
        if (defectQty) {
          const qty = Number(defectQty);
          if (!Number.isNaN(qty)) {
            form.setValue(`ipRows.${index}.defectQty`, qty, { shouldDirty: true });
          }
        }
      });

      toast.success(`Pasted ${Math.min(lines.length, IP_ROWS)} row(s) into In-Process Parts`);
    } catch {
      toast.error("Could not paste from clipboard");
    }
  }, [form]);

  return {
    form,
    computedFgRows,
    computedIpRows,
    fgOverallTotal,
    ipOverallTotal,
    isSubmitting,
    isSuccess,
    prefillApplied,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
    shiftOptions: SHIFT_OPTIONS,
    handlePasteIpRowsFromClipboard,
  };
}
