"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import {
  ASSEMBLY_PROCESSES,
  DEFECT_CATEGORIES,
  FOURM_ITEMS,
  PARTS_COUNT,
  PCR_ASSEMBLY_FIELD_LABELS,
  PROCESS_FIELD_KEYS,
  PART_FIELD_KEYS,
  type PartFieldKey,
  type ProcessFieldKey,
  type YesNoValue,
  getDefectCategoryFieldLabel,
  getFourMFieldLabel,
  getPartFieldLabel,
  getProcessFieldLabel,
} from "@/lib/constants/production-control-record-assembly";

const preprocessOptionalNumber = (val: unknown) => {
  if (val === "" || val === null || val === undefined) return "";
  const num = Number(val);
  return Number.isNaN(num) ? "" : num;
};

const optionalNumber = z.preprocess(
  preprocessOptionalNumber,
  z.union([z.number().min(0, "Value cannot be negative"), z.literal("")]).optional(),
);

const yesNoOptional = z.enum(["Yes", "No", ""]).optional();
const yesNoRequired = z.enum(["Yes", "No"], { error: "Please select Yes or No" });

const processFieldSchema = z.object({
  numberOfWorkers: optionalNumber,
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  breakTimeMinutes: optionalNumber,
  completedQuantity: optionalNumber,
  defectQuantity: optionalNumber,
  totalCompletedQuantity: optionalNumber,
  totalDefectQuantity: optionalNumber,
  productionInspector: z.string().optional(),
});

const defectCategorySchema = z.object({
  shift1: optionalNumber,
  shift2: optionalNumber,
  shift3: optionalNumber,
});

const partFieldSchema = z.object({
  partName: z.string().optional(),
  partNumber: z.string().optional(),
  quantity: optionalNumber,
  lossQuantity: optionalNumber,
  supplier: z.string().optional(),
  startLotNo: z.string().optional(),
  middleLotNo: z.string().optional(),
  endLotNo: z.string().optional(),
  regardingMarking: z.string().optional(),
});

const fourMShiftSchema = z.object({
  shift1: yesNoOptional,
  shift2: yesNoOptional,
  shift3: yesNoOptional,
});

const pcrAssemblySchema = z.object({
  moNo: z.string().optional(),
  creationDate: z.string().optional(),
  productionDate: z.string().min(1, "Production Date is required"),
  productionInstruction: z.string().optional(),
  productionPlanQuantity: optionalNumber,
  partName: z.string().min(1, "Part Name is required"),
  partNumber: z.string().min(1, "Part Number is required"),
  processes: z.array(processFieldSchema).length(ASSEMBLY_PROCESSES.length),
  defectCategories: z.array(defectCategorySchema).length(DEFECT_CATEGORIES.length),
  parts: z.array(partFieldSchema).length(PARTS_COUNT),
  fourM: z.object({
    Man: fourMShiftSchema,
    Machine: fourMShiftSchema,
    Method: fourMShiftSchema,
    Material: fourMShiftSchema,
  }),
  descriptionOfConcessions: yesNoRequired,
  concessionDetails: z.string().optional(),
  firstArticleContent: yesNoOptional,
  confirmedBy: z.string().optional(),
  approvedBy: z.string().optional(),
  issuedBy: z.string().optional(),
});

export type PCRAssemblyFormValues = z.infer<typeof pcrAssemblySchema>;
export type ProcessRowValues = PCRAssemblyFormValues["processes"][number];
export type DefectCategoryRowValues = PCRAssemblyFormValues["defectCategories"][number];
export type PartRowValues = PCRAssemblyFormValues["parts"][number];

export type FormFieldRef = {
  id: string;
  label: string;
};

type UsePCRAssemblyProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
};

function emptyProcess(): ProcessRowValues {
  return {
    numberOfWorkers: "",
    startTime: "",
    endTime: "",
    breakTimeMinutes: "",
    completedQuantity: "",
    defectQuantity: "",
    totalCompletedQuantity: "",
    totalDefectQuantity: "",
    productionInspector: "",
  };
}

function emptyDefectCategory(): DefectCategoryRowValues {
  return { shift1: "", shift2: "", shift3: "" };
}

function emptyPart(): PartRowValues {
  return {
    partName: "",
    partNumber: "",
    quantity: "",
    lossQuantity: "",
    supplier: "",
    startLotNo: "",
    middleLotNo: "",
    endLotNo: "",
    regardingMarking: "",
  };
}

function emptyFourMShifts() {
  return { shift1: "" as YesNoValue, shift2: "" as YesNoValue, shift3: "" as YesNoValue };
}

function buildDefaultValues(): PCRAssemblyFormValues {
  return {
    moNo: "",
    creationDate: "",
    productionDate: "",
    productionInstruction: "",
    productionPlanQuantity: "",
    partName: "",
    partNumber: "",
    processes: ASSEMBLY_PROCESSES.map(() => emptyProcess()),
    defectCategories: DEFECT_CATEGORIES.map(() => emptyDefectCategory()),
    parts: Array.from({ length: PARTS_COUNT }, () => emptyPart()),
    fourM: {
      Man: emptyFourMShifts(),
      Machine: emptyFourMShifts(),
      Method: emptyFourMShifts(),
      Material: emptyFourMShifts(),
    },
    descriptionOfConcessions: "No",
    concessionDetails: "",
    firstArticleContent: "",
    confirmedBy: "",
    approvedBy: "",
    issuedBy: "",
  };
}

function draftStorageKey(formId: string) {
  return `pcr-assembly-draft-${formId}`;
}

function toNumber(value: number | "" | undefined): number {
  if (value === "" || value === undefined) return 0;
  return value;
}

function effectiveProcessTotal(
  row: ProcessRowValues,
  key: "totalCompletedQuantity" | "totalDefectQuantity",
  sourceKey: "completedQuantity" | "defectQuantity",
): number {
  const total = row[key];
  if (total !== "" && total !== undefined) return toNumber(total);
  return toNumber(row[sourceKey]);
}

export function usePCRAssembly({ formId, formVersionId, fields }: UsePCRAssemblyProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const form = useForm<PCRAssemblyFormValues>({
    resolver: zodResolver(pcrAssemblySchema) as Resolver<PCRAssemblyFormValues>,
    defaultValues: buildDefaultValues(),
  });

  const watched = useWatch({ control: form.control });

  const processSummaries = useMemo(() => {
    return (watched.processes ?? []).map((row) => ({
      workers: toNumber(row?.numberOfWorkers),
      completed: toNumber(row?.completedQuantity),
      defect: toNumber(row?.defectQuantity),
      totalCompleted: effectiveProcessTotal(
        row ?? emptyProcess(),
        "totalCompletedQuantity",
        "completedQuantity",
      ),
      totalDefect: effectiveProcessTotal(
        row ?? emptyProcess(),
        "totalDefectQuantity",
        "defectQuantity",
      ),
    }));
  }, [watched.processes]);

  const processGrandTotals = useMemo(
    () => ({
      workers: processSummaries.reduce((sum, row) => sum + row.workers, 0),
      completed: processSummaries.reduce((sum, row) => sum + row.completed, 0),
      defect: processSummaries.reduce((sum, row) => sum + row.defect, 0),
      totalCompleted: processSummaries.reduce((sum, row) => sum + row.totalCompleted, 0),
      totalDefect: processSummaries.reduce((sum, row) => sum + row.totalDefect, 0),
    }),
    [processSummaries],
  );

  const defectCategoryTotals = useMemo(() => {
    return (watched.defectCategories ?? []).map((row) => ({
      shift1: toNumber(row?.shift1),
      shift2: toNumber(row?.shift2),
      shift3: toNumber(row?.shift3),
      total: toNumber(row?.shift1) + toNumber(row?.shift2) + toNumber(row?.shift3),
    }));
  }, [watched.defectCategories]);

  const showConcessionDetails = watched.descriptionOfConcessions === "Yes";

  useEffect(() => {
    const processes = watched.processes ?? [];
    processes.forEach((row, index) => {
      if (!row) return;
      const completed = row.completedQuantity;
      const defect = row.defectQuantity;
      const hasCompleted = completed !== "" && completed !== undefined;
      const hasDefect = defect !== "" && defect !== undefined;

      const nextTotalCompleted =
        row.totalCompletedQuantity !== "" && row.totalCompletedQuantity !== undefined
          ? row.totalCompletedQuantity
          : hasCompleted
            ? completed
            : "";

      const nextTotalDefect =
        row.totalDefectQuantity !== "" && row.totalDefectQuantity !== undefined
          ? row.totalDefectQuantity
          : hasDefect
            ? defect
            : "";

      if (nextTotalCompleted !== row.totalCompletedQuantity) {
        form.setValue(`processes.${index}.totalCompletedQuantity`, nextTotalCompleted, {
          shouldDirty: false,
        });
      }
      if (nextTotalDefect !== row.totalDefectQuantity) {
        form.setValue(`processes.${index}.totalDefectQuantity`, nextTotalDefect, {
          shouldDirty: false,
        });
      }
    });
  }, [watched.processes, form]);

  const mapToSubmissionValues = useCallback(
    (values: PCRAssemblyFormValues) => {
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
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.moNo),
          value: serializeOptionalString(values.moNo),
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.creationDate),
          value: serializeOptionalString(values.creationDate) || null,
        },
        { fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.productionDate), value: values.productionDate },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.productionInstruction),
          value: serializeOptionalString(values.productionInstruction),
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity),
          value: serializeOptionalNumber(values.productionPlanQuantity),
        },
        { fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.partName), value: values.partName },
        { fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.partNumber), value: values.partNumber },
      );

      values.processes.forEach((row, index) => {
        const process = ASSEMBLY_PROCESSES[index]!;
        for (const key of PROCESS_FIELD_KEYS) {
          const val = row[key as ProcessFieldKey];
          const label = getProcessFieldLabel(process, key as ProcessFieldKey);
          submissionValues.push({
            fieldId: getFieldId(label),
            value:
              typeof val === "number"
                ? val
                : val === ""
                  ? null
                  : (val as string) || null,
          });
        }
      });

      values.defectCategories.forEach((row, index) => {
        const category = DEFECT_CATEGORIES[index]!;
        for (const shiftIndex of [1, 2, 3] as const) {
          const shiftKey = shiftIndex === 1 ? "shift1" : shiftIndex === 2 ? "shift2" : "shift3";
          const val = row[shiftKey];
          const label = getDefectCategoryFieldLabel(category, shiftIndex);
          submissionValues.push({
            fieldId: getFieldId(label),
            value: serializeOptionalNumber(val),
          });
        }
      });

      values.parts.forEach((row, index) => {
        const partIndex = index + 1;
        for (const key of PART_FIELD_KEYS) {
          const val = row[key as PartFieldKey];
          const label = getPartFieldLabel(partIndex, key as PartFieldKey);
          submissionValues.push({
            fieldId: getFieldId(label),
            value:
              typeof val === "number"
                ? val
                : val === ""
                  ? null
                  : (val as string) || null,
          });
        }
      });

      for (const item of FOURM_ITEMS) {
        for (const shiftKey of ["shift1", "shift2", "shift3"] as const) {
          const shiftIndex = shiftKey === "shift1" ? 1 : shiftKey === "shift2" ? 2 : 3;
          const label = getFourMFieldLabel(item, shiftIndex);
          const val = values.fourM[item][shiftKey];
          submissionValues.push({
            fieldId: getFieldId(label),
            value: val || null,
          });
        }
      }

      submissionValues.push(
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.descriptionOfConcessions),
          value: values.descriptionOfConcessions,
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.concessionDetails),
          value: showConcessionDetails
            ? serializeOptionalString(values.concessionDetails)
            : null,
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.firstArticleContent),
          value: values.firstArticleContent || null,
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.confirmedBy),
          value: serializeOptionalString(values.confirmedBy),
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.approvedBy),
          value: serializeOptionalString(values.approvedBy),
        },
        {
          fieldId: getFieldId(PCR_ASSEMBLY_FIELD_LABELS.issuedBy),
          value: serializeOptionalString(values.issuedBy),
        },
      );

      return submissionValues;
    },
    [fieldIdByLabel, showConcessionDetails],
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
      toast.success("Production Control Record (Assembly) submitted successfully");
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
      const parsed = JSON.parse(saved) as PCRAssemblyFormValues;
      form.reset({
        ...buildDefaultValues(),
        ...parsed,
        processes: ASSEMBLY_PROCESSES.map((_, i) => ({
          ...emptyProcess(),
          ...parsed.processes?.[i],
        })),
        defectCategories: DEFECT_CATEGORIES.map((_, i) => ({
          ...emptyDefectCategory(),
          ...parsed.defectCategories?.[i],
        })),
        parts: Array.from({ length: PARTS_COUNT }, (_, i) => ({
          ...emptyPart(),
          ...parsed.parts?.[i],
        })),
        fourM: {
          Man: { ...emptyFourMShifts(), ...parsed.fourM?.Man },
          Machine: { ...emptyFourMShifts(), ...parsed.fourM?.Machine },
          Method: { ...emptyFourMShifts(), ...parsed.fourM?.Method },
          Material: { ...emptyFourMShifts(), ...parsed.fourM?.Material },
        },
      });
    } catch {
      // ignore corrupt draft data
    }
  }, [form, formId]);

  return {
    form,
    processSummaries,
    processGrandTotals,
    defectCategoryTotals,
    showConcessionDetails,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  };
}
