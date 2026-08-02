"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import {
  HEADER_FIELD_LABELS,
  HOUR_SLOTS,
  SLOT_FIELDS,
  getSlotFieldLabel,
  type SlotFieldKey,
} from "@/lib/constants/management-board";

const preprocessOptionalNumber = (val: unknown) => {
  if (val === "" || val === null || val === undefined) return "";
  const num = Number(val);
  return Number.isNaN(num) ? "" : num;
};

const optionalNumber = z.preprocess(
  preprocessOptionalNumber,
  z.union([z.number(), z.literal("")]).optional(),
);

const slotRowSchema = z.object({
  partName: z.string().optional(),
  partNumber: z.string().optional(),
  planRhQty: optionalNumber,
  planLhQty: optionalNumber,
  planSum: optionalNumber,
  actualRhQty: optionalNumber,
  actualLhQty: optionalNumber,
  actualSum: optionalNumber,
  differenceRh: optionalNumber,
  differenceLh: optionalNumber,
  differenceSum: optionalNumber,
  reason: z.string().optional(),
  checkedBy: z.string().optional(),
});

const managementBoardSchema = z.object({
  date: z.string().min(1, "Date is required"),
  machineLine: z.string().min(1, "Machine No. / Line No. is required"),
  process: z.string().min(1, "Process is required"),
  cycleTime: z.string().optional(),
  workerName: z.string().min(1, "Worker Name is required"),
  partName: z.string().min(1, "Part Name is required"),
  targetEfficiency: z.string().optional(),
  technician: z.string().min(1, "Technician is required"),
  partNo: z.string().min(1, "Part No. is required"),
  targetDefect: z.string().optional(),
  materialLot: z.string().optional(),
  standardMoldingWeight: z.string().optional(),
  slots: z.tuple(
    Array.from({ length: HOUR_SLOTS.length }, () => slotRowSchema) as [
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
      typeof slotRowSchema,
    ],
  ),
  startCount: optionalNumber,
  endCount: optionalNumber,
  approvedBy: z.string().optional(),
});

export type ManagementBoardFormValues = z.infer<typeof managementBoardSchema>;

export type SlotRowValues = ManagementBoardFormValues["slots"][number];

export type FormFieldRef = {
  id: string;
  label: string;
};

type UseManagementBoardProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
};

const SLOT_KEY_BY_FIELD: Record<SlotFieldKey, keyof SlotRowValues> = {
  "Part Name": "partName",
  "Part Number": "partNumber",
  "Plan RH Qty": "planRhQty",
  "Plan LH Qty": "planLhQty",
  "Plan Sum": "planSum",
  "Actual RH Qty": "actualRhQty",
  "Actual LH Qty": "actualLhQty",
  "Actual Sum": "actualSum",
  "Difference RH": "differenceRh",
  "Difference LH": "differenceLh",
  "Difference Sum": "differenceSum",
  "Reason for Delay/Advance": "reason",
  "Checked By": "checkedBy",
};

function emptySlotRow(): SlotRowValues {
  return {
    partName: "",
    partNumber: "",
    planRhQty: "",
    planLhQty: "",
    planSum: "",
    actualRhQty: "",
    actualLhQty: "",
    actualSum: "",
    differenceRh: "",
    differenceLh: "",
    differenceSum: "",
    reason: "",
    checkedBy: "",
  };
}

function buildDefaultValues(): ManagementBoardFormValues {
  return {
    date: "",
    machineLine: "",
    process: "",
    cycleTime: "",
    workerName: "",
    partName: "",
    targetEfficiency: "",
    technician: "",
    partNo: "",
    targetDefect: "",
    materialLot: "",
    standardMoldingWeight: "",
    slots: HOUR_SLOTS.map(() => emptySlotRow()) as ManagementBoardFormValues["slots"],
    startCount: "",
    endCount: "",
    approvedBy: "",
  };
}

function draftStorageKey(formId: string) {
  return `mgmt-board-draft-${formId}`;
}

function toNumber(value: number | string | "" | undefined): number {
  if (value === "" || value === undefined) return 0;
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
}

function calcSlotRow(row: SlotRowValues): SlotRowValues {
  const planRh = toNumber(row.planRhQty);
  const planLh = toNumber(row.planLhQty);
  const actualRh = toNumber(row.actualRhQty);
  const actualLh = toNumber(row.actualLhQty);
  const planSum = planRh + planLh;
  const actualSum = actualRh + actualLh;

  return {
    ...row,
    planSum: planSum || row.planRhQty !== "" || row.planLhQty !== "" ? planSum : "",
    actualSum:
      actualSum || row.actualRhQty !== "" || row.actualLhQty !== "" ? actualSum : "",
    differenceRh:
      row.planRhQty !== "" || row.actualRhQty !== ""
        ? actualRh - planRh
        : "",
    differenceLh:
      row.planLhQty !== "" || row.actualLhQty !== ""
        ? actualLh - planLh
        : "",
    differenceSum:
      planSum || actualSum || row.planRhQty !== "" || row.actualLhQty !== ""
        ? actualSum - planSum
        : "",
  };
}

export type SlotTotals = {
  planRh: number;
  planLh: number;
  planSum: number;
  actualRh: number;
  actualLh: number;
  actualSum: number;
  differenceRh: number;
  differenceLh: number;
  differenceSum: number;
};

type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export function slotFieldPath<K extends keyof SlotRowValues>(
  index: SlotIndex,
  key: K,
): `slots.${SlotIndex}.${K & string}` {
  return `slots.${index}.${String(key)}` as `slots.${SlotIndex}.${K & string}`;
}

function sumSlots(slots: SlotRowValues[]): SlotTotals {
  return slots.reduce<SlotTotals>(
    (acc, row) => {
      const calc = calcSlotRow(row);
      return {
        planRh: acc.planRh + toNumber(calc.planRhQty),
        planLh: acc.planLh + toNumber(calc.planLhQty),
        planSum: acc.planSum + toNumber(calc.planSum),
        actualRh: acc.actualRh + toNumber(calc.actualRhQty),
        actualLh: acc.actualLh + toNumber(calc.actualLhQty),
        actualSum: acc.actualSum + toNumber(calc.actualSum),
        differenceRh: acc.differenceRh + toNumber(calc.differenceRh),
        differenceLh: acc.differenceLh + toNumber(calc.differenceLh),
        differenceSum: acc.differenceSum + toNumber(calc.differenceSum),
      };
    },
    {
      planRh: 0,
      planLh: 0,
      planSum: 0,
      actualRh: 0,
      actualLh: 0,
      actualSum: 0,
      differenceRh: 0,
      differenceLh: 0,
      differenceSum: 0,
    },
  );
}

export function useManagementBoard({ formId, formVersionId, fields }: UseManagementBoardProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const form = useForm<ManagementBoardFormValues>({
    resolver: zodResolver(managementBoardSchema) as Resolver<ManagementBoardFormValues>,
    defaultValues: buildDefaultValues(),
  });

  const watchedSlots = useWatch({ control: form.control, name: "slots" });

  const computedSlots = useMemo(
    () => (watchedSlots ?? []).map((row) => calcSlotRow(row ?? emptySlotRow())),
    [watchedSlots],
  );

  const grandTotals = useMemo(() => sumSlots(computedSlots), [computedSlots]);

  useEffect(() => {
    const currentSlots = form.getValues("slots");
    computedSlots.forEach((row, index) => {
      const current = currentSlots[index as SlotIndex];
      if (
        current.planSum !== row.planSum ||
        current.actualSum !== row.actualSum ||
        current.differenceRh !== row.differenceRh ||
        current.differenceLh !== row.differenceLh ||
        current.differenceSum !== row.differenceSum
      ) {
        form.setValue(slotFieldPath(index as SlotIndex, "planSum"), row.planSum, {
          shouldDirty: true,
        });
        form.setValue(slotFieldPath(index as SlotIndex, "actualSum"), row.actualSum, {
          shouldDirty: true,
        });
        form.setValue(slotFieldPath(index as SlotIndex, "differenceRh"), row.differenceRh, {
          shouldDirty: true,
        });
        form.setValue(slotFieldPath(index as SlotIndex, "differenceLh"), row.differenceLh, {
          shouldDirty: true,
        });
        form.setValue(slotFieldPath(index as SlotIndex, "differenceSum"), row.differenceSum, {
          shouldDirty: true,
        });
      }
    });
  }, [computedSlots, form]);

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
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.machineLine),
          value: values.machineLine,
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.process), value: values.process },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.cycleTime),
          value: serializeOptionalString(values.cycleTime),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.workerName), value: values.workerName },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partName), value: values.partName },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.targetEfficiency),
          value: serializeOptionalString(values.targetEfficiency),
        },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.technician), value: values.technician },
        { fieldId: getFieldId(HEADER_FIELD_LABELS.partNo), value: values.partNo },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.targetDefect),
          value: serializeOptionalString(values.targetDefect),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.materialLot),
          value: serializeOptionalString(values.materialLot),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.standardMoldingWeight),
          value: serializeOptionalString(values.standardMoldingWeight),
        },
      );

      values.slots.forEach((slot, slotIndex) => {
        const calculated = calcSlotRow(slot);
        const slotLabel = HOUR_SLOTS[slotIndex];
        for (const fieldKey of SLOT_FIELDS) {
          const formKey = SLOT_KEY_BY_FIELD[fieldKey];
          const val = calculated[formKey];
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

      submissionValues.push(
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.startCount),
          value: serializeOptionalNumber(values.startCount),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.endCount),
          value: serializeOptionalNumber(values.endCount),
        },
        {
          fieldId: getFieldId(HEADER_FIELD_LABELS.approvedBy),
          value: serializeOptionalString(values.approvedBy),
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
      setIsSuccess(true);
      toast.success("Parts Manufacturing Management Board submitted successfully");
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
      const parsed = JSON.parse(saved) as ManagementBoardFormValues;
      const defaults = buildDefaultValues();
      form.reset({
        ...defaults,
        ...parsed,
        slots: HOUR_SLOTS.map(
          (_, i) =>
            ({
              ...emptySlotRow(),
              ...parsed.slots?.[i],
            }) as SlotRowValues,
        ) as ManagementBoardFormValues["slots"],
      });
    } catch {
      // ignore corrupt draft data
    }
  }, [form, formId]);

  return {
    form,
    computedSlots,
    grandTotals,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  };
}

export function differenceClass(value: number | "" | undefined): string {
  if (value === "" || value === undefined) return "text-gray-500 dark:text-gray-400";
  if (value > 0) return "text-green-600 dark:text-green-400";
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-gray-500 dark:text-gray-400";
}
