"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import {
  DEFECT_LABELS,
  DEFAULT_PERIOD_HEADERS,
  MOLDING_FIELD_LABELS,
} from "@/lib/constants/molding-tally-sheet";

const preprocessOptionalNumber = (val: unknown) => {
  if (val === "" || val === null || val === undefined) return "";
  const num = Number(val);
  return Number.isNaN(num) ? "" : num;
};

const preprocessRequiredNumber = (val: unknown) => {
  if (val === "" || val === null || val === undefined) return undefined;
  const num = Number(val);
  return Number.isNaN(num) ? undefined : num;
};

const optionalNumber = z.preprocess(
  preprocessOptionalNumber,
  z.union([z.number().min(0, "Value cannot be negative"), z.literal("")]).optional(),
);

const requiredNumber = z.preprocess(
  preprocessRequiredNumber,
  z
    .number({ error: "This field is required" })
    .min(0, "Value cannot be negative"),
);

const defectPeriodSchema = z.object({
  period1: optionalNumber,
  period2: optionalNumber,
  period3: optionalNumber,
});

const moldingTallySheetSchema = z.object({
  dateShift: z.string().min(1, "Date & Shift is required"),
  ldNo: z.string().optional(),
  machineNo: z.string().min(1, "Machine No. is required"),
  modelName: z.string().min(1, "Model Name is required"),
  partNumber: z.string().min(1, "Part Number is required"),
  partName: z.string().min(1, "Part Name is required"),
  startTime: z.string().min(1, "Start Time is required"),
  endTime: z.string().min(1, "End Time is required"),
  machineStartCount: optionalNumber,
  machineEndCount: optionalNumber,
  totalGoodParts: requiredNumber,
  periodHeaders: z.tuple([z.string(), z.string(), z.string()]),
  defects: z.record(z.string(), defectPeriodSchema),
  totalStartupRejects: optionalNumber,
  operatorName: z.string().min(1, "Operator Name is required"),
  checkedBy: z.string().min(1, "Checked By is required"),
  approvedBy: z.string().optional(),
  totalPurge: optionalNumber,
  additionalRemarks: z.string().optional(),
});

export type MoldingTallySheetFormValues = z.infer<typeof moldingTallySheetSchema>;

export type FormFieldRef = {
  id: string;
  label: string;
};

type UseMoldingTallySheetProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
};

function toNumber(value: number | string | "" | undefined): number {
  if (value === "" || value === undefined) return 0;
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
}

function buildDefaultDefects(): Record<string, { period1: ""; period2: ""; period3: "" }> {
  return Object.fromEntries(
    DEFECT_LABELS.map((label) => [label, { period1: "", period2: "", period3: "" }]),
  );
}

function buildDefaultValues() {
  return {
    dateShift: "",
    ldNo: "",
    machineNo: "",
    modelName: "",
    partNumber: "",
    partName: "",
    startTime: "",
    endTime: "",
    machineStartCount: "" as const,
    machineEndCount: "" as const,
    totalGoodParts: "" as unknown as number,
    periodHeaders: [...DEFAULT_PERIOD_HEADERS] as [string, string, string],
    defects: buildDefaultDefects(),
    totalStartupRejects: "" as const,
    operatorName: "",
    checkedBy: "",
    approvedBy: "",
    totalPurge: "" as const,
    additionalRemarks: "",
  } satisfies Partial<MoldingTallySheetFormValues> & {
    totalGoodParts: number | "";
    machineStartCount: number | "";
    machineEndCount: number | "";
    totalStartupRejects: number | "";
    totalPurge: number | "";
  };
}

function draftStorageKey(formId: string) {
  return `molding-tally-draft-${formId}`;
}

export function useMoldingTallySheet({
  formId,
  formVersionId,
  fields,
}: UseMoldingTallySheetProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const form = useForm<MoldingTallySheetFormValues>({
    resolver: zodResolver(moldingTallySheetSchema) as Resolver<MoldingTallySheetFormValues>,
    defaultValues: buildDefaultValues() as MoldingTallySheetFormValues,
  });

  const watched = useWatch({ control: form.control });

  const defectTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const label of DEFECT_LABELS) {
      const periods = watched.defects?.[label];
      totals[label] =
        toNumber(periods?.period1) +
        toNumber(periods?.period2) +
        toNumber(periods?.period3);
    }
    return totals;
  }, [watched.defects]);

  const grandTotalNG = useMemo(
    () => Object.values(defectTotals).reduce((sum, value) => sum + value, 0),
    [defectTotals],
  );

  const totalGoodParts = toNumber(watched.totalGoodParts);
  const totalStartupRejects = toNumber(watched.totalStartupRejects);

  const totalPartsProduced = useMemo(
    () => totalGoodParts + grandTotalNG + totalStartupRejects,
    [totalGoodParts, grandTotalNG, totalStartupRejects],
  );

  const yieldPercent = useMemo(() => {
    if (totalPartsProduced <= 0) return 0;
    return Math.round((totalGoodParts / totalPartsProduced) * 10000) / 100;
  }, [totalGoodParts, totalPartsProduced]);

  const mapToSubmissionValues = useCallback(
    (values: MoldingTallySheetFormValues) => {
      const getFieldId = (label: string) => {
        const id = fieldIdByLabel.get(label);
        if (!id) throw new Error(`Field not found: ${label}`);
        return id;
      };

      const serializeOptionalNumber = (value: number | "" | undefined) => {
        if (value === "" || value === undefined) return null;
        return value;
      };

      const submissionValues: { fieldId: string; value: string | number | boolean | null }[] =
        [
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.dateShift), value: values.dateShift },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.ldNo), value: values.ldNo || null },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.machineNo), value: values.machineNo },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.modelName), value: values.modelName },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.partNumber), value: values.partNumber },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.partName), value: values.partName },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.startTime), value: values.startTime },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.endTime), value: values.endTime },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.machineStartCount),
            value: serializeOptionalNumber(values.machineStartCount),
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.machineEndCount),
            value: serializeOptionalNumber(values.machineEndCount),
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.totalGoodParts),
            value: values.totalGoodParts,
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.totalNoGoodParts),
            value: grandTotalNG,
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.totalPartsProduced),
            value: totalPartsProduced,
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.totalStartupRejects),
            value: serializeOptionalNumber(values.totalStartupRejects),
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.operatorName),
            value: values.operatorName,
          },
          { fieldId: getFieldId(MOLDING_FIELD_LABELS.checkedBy), value: values.checkedBy },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.approvedBy),
            value: values.approvedBy || null,
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.totalPurge),
            value: serializeOptionalNumber(values.totalPurge),
          },
          {
            fieldId: getFieldId(MOLDING_FIELD_LABELS.additionalRemarks),
            value: values.additionalRemarks || null,
          },
        ];

      for (const label of DEFECT_LABELS) {
        const defectData = values.defects[label];
        const total = defectTotals[label];
        submissionValues.push({
          fieldId: getFieldId(label),
          value: JSON.stringify({
            periodHeaders: values.periodHeaders,
            periods: [
              toNumber(defectData?.period1),
              toNumber(defectData?.period2),
              toNumber(defectData?.period3),
            ],
            total,
          }),
        });
      }

      return submissionValues;
    },
    [defectTotals, fieldIdByLabel, grandTotalNG, totalPartsProduced],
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
      toast.success("Molding Tally Sheet submitted successfully");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Submission failed");
    } finally {
      setIsSubmitting(false);
    }
  });

  const resetForAnother = useCallback(() => {
    form.reset(buildDefaultValues());
    setIsSuccess(false);
  }, [form]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftStorageKey(formId));
      if (!saved) return;
      const parsed = JSON.parse(saved) as MoldingTallySheetFormValues;
      form.reset({
        ...buildDefaultValues(),
        ...parsed,
        defects: { ...buildDefaultDefects(), ...parsed.defects },
      });
    } catch {
      // ignore corrupt draft data
    }
  }, [form, formId]);

  return {
    form,
    defectTotals,
    grandTotalNG,
    totalPartsProduced,
    yieldPercent,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  };
}
