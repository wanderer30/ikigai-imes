"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { createSubmissionAction } from "@/lib/actions/submission.actions";
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import {
  FOURM_ITEMS,
  MATERIAL_FIELD_KEYS,
  PMCR_FIELD_LABELS,
  SHIFT_FIELD_KEYS,
  type MaterialFieldKey,
  type ShiftFieldKey,
  type YesNoValue,
  getFourMFieldLabel,
  getMaterialFieldLabel,
  getShiftFieldLabel,
} from "@/lib/constants/parts-manufacturing-control-record";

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

const requiredDate = z.string().min(1, "Production Date is required");

const optionalDate = z.string().optional();

const yesNoOptional = z.enum(["Yes", "No", ""]).optional();

const yesNoRequired = z.enum(["Yes", "No"], { error: "Please select Yes or No" });

const shiftFieldSchema = z.object({
  productionOperator: z.string().optional(),
  technician: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  setupTime: optionalNumber,
  lossTime: optionalNumber,
  breakTime: optionalNumber,
  shotsCount: optionalNumber,
  okQuantity: optionalNumber,
  defectQuantity: optionalNumber,
  moldingTempStart: optionalNumber,
  moldingTempEnd: optionalNumber,
  standardMoldingTemp: optionalNumber,
});

const materialFieldSchema = z.object({
  materialName: z.string().optional(),
  startLotNo: z.string().optional(),
  endLotNo: z.string().optional(),
  moldingWeight: optionalNumber,
  standardMoldingWeight: optionalNumber,
});

const fourMShiftSchema = z.object({
  shift1: yesNoOptional,
  shift2: yesNoOptional,
  shift3: yesNoOptional,
});

const pmcrSchema = z.object({
  moNo: z.string().optional(),
  productionDate: requiredDate,
  productionInstruction: z.string().optional(),
  datePrepared: optionalDate,
  productionQuantity: optionalNumber,
  partName: z.string().min(1, "Part Name is required"),
  partNumber: z.string().min(1, "Part Number is required"),
  productionPlanner: z.string().optional(),
  supervisor: z.string().optional(),
  shifts: z.tuple([shiftFieldSchema, shiftFieldSchema, shiftFieldSchema]),
  materials: z.tuple([materialFieldSchema, materialFieldSchema, materialFieldSchema]),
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
});

export type PMCRFormValues = z.infer<typeof pmcrSchema>;

export type FormFieldRef = {
  id: string;
  label: string;
};

type UsePMCRProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
};

function emptyShift() {
  return {
    productionOperator: "",
    technician: "",
    startTime: "",
    endTime: "",
    setupTime: "" as const,
    lossTime: "" as const,
    breakTime: "" as const,
    shotsCount: "" as const,
    okQuantity: "" as const,
    defectQuantity: "" as const,
    moldingTempStart: "" as const,
    moldingTempEnd: "" as const,
    standardMoldingTemp: "" as const,
  };
}

function emptyMaterial() {
  return {
    materialName: "",
    startLotNo: "",
    endLotNo: "",
    moldingWeight: "" as const,
    standardMoldingWeight: "" as const,
  };
}

function emptyFourMShifts() {
  return { shift1: "" as YesNoValue, shift2: "" as YesNoValue, shift3: "" as YesNoValue };
}

function buildDefaultValues(): PMCRFormValues {
  return {
    moNo: "",
    productionDate: "",
    productionInstruction: "",
    datePrepared: "",
    productionQuantity: "",
    partName: "",
    partNumber: "",
    productionPlanner: "",
    supervisor: "",
    shifts: [emptyShift(), emptyShift(), emptyShift()],
    materials: [emptyMaterial(), emptyMaterial(), emptyMaterial()],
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
  };
}

function draftStorageKey(formId: string) {
  return `pmcr-draft-${formId}`;
}

function toNumber(value: number | string | "" | undefined): number {
  if (value === "" || value === undefined) return 0;
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
}

export function usePMCR({ formId, formVersionId, fields }: UsePMCRProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const form = useForm<PMCRFormValues>({
    resolver: zodResolver(pmcrSchema) as Resolver<PMCRFormValues>,
    defaultValues: buildDefaultValues(),
  });

  const watched = useWatch({ control: form.control });

  const shiftSummaries = useMemo(() => {
    return (watched.shifts ?? []).map((shift) => ({
      ok: toNumber(shift?.okQuantity),
      defect: toNumber(shift?.defectQuantity),
      shots: toNumber(shift?.shotsCount),
      total: toNumber(shift?.okQuantity) + toNumber(shift?.defectQuantity),
    }));
  }, [watched.shifts]);

  const grandTotals = useMemo(
    () => ({
      shots: shiftSummaries.reduce((sum, s) => sum + s.shots, 0),
      ok: shiftSummaries.reduce((sum, s) => sum + s.ok, 0),
      defect: shiftSummaries.reduce((sum, s) => sum + s.defect, 0),
    }),
    [shiftSummaries],
  );

  const showConcessionDetails = watched.descriptionOfConcessions === "Yes";

  const mapToSubmissionValues = useCallback(
    (values: PMCRFormValues) => {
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
        { fieldId: getFieldId(PMCR_FIELD_LABELS.moNo), value: serializeOptionalString(values.moNo) },
        { fieldId: getFieldId(PMCR_FIELD_LABELS.productionDate), value: values.productionDate },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.productionInstruction),
          value: serializeOptionalString(values.productionInstruction),
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.datePrepared),
          value: serializeOptionalString(values.datePrepared) || null,
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.productionQuantity),
          value: serializeOptionalNumber(values.productionQuantity),
        },
        { fieldId: getFieldId(PMCR_FIELD_LABELS.partName), value: values.partName },
        { fieldId: getFieldId(PMCR_FIELD_LABELS.partNumber), value: values.partNumber },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.productionPlanner),
          value: serializeOptionalString(values.productionPlanner),
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.supervisor),
          value: serializeOptionalString(values.supervisor),
        },
      );

      values.shifts.forEach((shift, index) => {
        const shiftNum = index + 1;
        for (const key of SHIFT_FIELD_KEYS) {
          const val = shift[key as ShiftFieldKey];
          const label = getShiftFieldLabel(shiftNum, key as ShiftFieldKey);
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

      values.materials.forEach((material, index) => {
        const materialNum = index + 1;
        for (const key of MATERIAL_FIELD_KEYS) {
          const val = material[key as MaterialFieldKey];
          const label = getMaterialFieldLabel(materialNum, key as MaterialFieldKey);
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
          fieldId: getFieldId(PMCR_FIELD_LABELS.descriptionOfConcessions),
          value: values.descriptionOfConcessions,
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.concessionDetails),
          value: showConcessionDetails
            ? serializeOptionalString(values.concessionDetails)
            : null,
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.firstArticleContent),
          value: values.firstArticleContent || null,
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.confirmedBy),
          value: serializeOptionalString(values.confirmedBy),
        },
        {
          fieldId: getFieldId(PMCR_FIELD_LABELS.approvedBy),
          value: serializeOptionalString(values.approvedBy),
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
      toast.success("Parts Manufacturing Control Record submitted successfully");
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
      const parsed = JSON.parse(saved) as PMCRFormValues;
      form.reset({
        ...buildDefaultValues(),
        ...parsed,
        shifts: [
          { ...emptyShift(), ...parsed.shifts?.[0] },
          { ...emptyShift(), ...parsed.shifts?.[1] },
          { ...emptyShift(), ...parsed.shifts?.[2] },
        ],
        materials: [
          { ...emptyMaterial(), ...parsed.materials?.[0] },
          { ...emptyMaterial(), ...parsed.materials?.[1] },
          { ...emptyMaterial(), ...parsed.materials?.[2] },
        ],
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
    shiftSummaries,
    grandTotals,
    showConcessionDetails,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  };
}
