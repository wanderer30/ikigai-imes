"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch, type Resolver } from "react-hook-form";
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
import { markFormSubmittedInSession } from "@/lib/utils/form-draft-keys";
import { notifyAssemblyPacketRefresh } from "@/lib/utils/assembly-packet-refresh";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import {
  optionalNumberNonNegative as optionalNumber,
  type FormFieldRef,
} from "@/lib/utils/dedicated-form-helpers";
import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  DEFECT_CATEGORIES,
  DEFECT_CATEGORY_DEFAULT_RESPONSIBLE,
  DEFECT_RESPONSIBLE_OPTIONS,
  FOURM_ITEMS,
  PARTS_COUNT,
  PCR_ASSEMBLY_FIELD_LABELS,
  PCR_ASSEMBLY_FORM_NAME,
  PCR_ASSEMBLY_LEGACY_FIELD_LABELS,
  PART_FIELD_KEYS,
  PROCESS_FIELD_KEYS,
  SHIFT_DEFAULT_TIMES,
  type PartFieldKey,
  type ProcessFieldKey,
  type YesNoValue,
  getDefectCategoryFieldLabel,
  getFourMFieldLabel,
  getPartFieldLabel,
  getProcessFieldLabel,
} from "@/lib/constants/production-control-record-assembly";
import {
  ASSEMBLY_PARTS_CATALOG,
} from "@/lib/constants/assembly-parts-catalog";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";

const yesNoOptional = z.enum(["Yes", "No", ""]).optional();
const yesNoRequired = z.enum(["Yes", "No"], { error: "Please select Yes or No" });

const shiftProductionSchema = z.object({
  completedQuantity: optionalNumber,
  defectQuantity: optionalNumber,
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  processWorkers: z.array(z.string()).length(ASSEMBLY_PROCESSES.length),
  productionInspector: z.string().optional(),
  lineNurse: z.string().optional(),
  breakTimeMinutes: optionalNumber,
});

const defectCategorySchema = z.object({
  shift1: optionalNumber,
  shift2: optionalNumber,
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
});

const daySummarySchema = z.object({
  startTimeDay: z.string().optional(),
  endTimeDay: z.string().optional(),
});

const pcrAssemblySchema = z.object({
  moNo: z.string().optional(),
  creationDate: z.string().optional(),
  productionDate: z.string().min(1, "Production Date is required"),
  productionInstruction: z.string().optional(),
  productionPlanQuantity: optionalNumber,
  partName: z.string().min(1, "Part Name is required"),
  partNumber: z.string().min(1, "Part Number is required"),
  productionShifts: z.array(shiftProductionSchema).length(2),
  daySummary: daySummarySchema,
  defectCategories: z.array(defectCategorySchema).length(DEFECT_CATEGORIES.length),
  defectCategoryLabels: z.array(z.string()).length(DEFECT_CATEGORIES.length),
  defectCategoryResponsible: z
    .array(z.enum(DEFECT_RESPONSIBLE_OPTIONS))
    .length(DEFECT_CATEGORIES.length),
  parts: z.array(partFieldSchema).length(PARTS_COUNT),
  fourM: z.object({
    Man: fourMShiftSchema,
    Machine: fourMShiftSchema,
    Method: fourMShiftSchema,
    Material: fourMShiftSchema,
  }),
  descriptionOfConcessions: yesNoRequired,
  concessionDetails: z.string().optional(),
  firstArticleContent: z.string().optional(),
  signOffRemarks: z.string().optional(),
  confirmedBy: z.string().optional(),
  approvedBy: z.string().optional(),
  issuedBy: z.string().optional(),
});

export type PCRAssemblyFormValues = z.infer<typeof pcrAssemblySchema>;
export type ShiftProductionRowValues = PCRAssemblyFormValues["productionShifts"][number];
export type DefectCategoryRowValues = PCRAssemblyFormValues["defectCategories"][number];
export type PartRowValues = PCRAssemblyFormValues["parts"][number];

export type { FormFieldRef };

type UsePCRAssemblyProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  shiftPrefill?: PCRAssemblyShiftPrefill | null;
} & DedicatedFormEditProps;

function getDefaultProductionDateString(): string {
  return getProductionDayKey();
}

function toDatetimeLocal(dateStr: string, time: string, addDays = 0): string {
  const base = dateStr || getDefaultProductionDateString();
  const [y, m, d] = base.split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  date.setDate(date.getDate() + addDays);
  const [hh, mm] = time.split(":");
  date.setHours(Number(hh), Number(mm), 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function emptyShiftProduction(): ShiftProductionRowValues {
  return {
    completedQuantity: "",
    defectQuantity: "",
    startTime: "",
    endTime: "",
    processWorkers: ASSEMBLY_PROCESSES.map(() => ""),
    productionInspector: "",
    lineNurse: "",
    breakTimeMinutes: "",
  };
}

function emptyDefectCategory(): DefectCategoryRowValues {
  return { shift1: "", shift2: "" };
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

function buildPartFromCatalog(index: number): PartRowValues {
  const entry = ASSEMBLY_PARTS_CATALOG[index];
  if (!entry) return emptyPart();
  return {
    ...emptyPart(),
    partName: entry.partName,
    partNumber: entry.partNumber,
    supplier: entry.supplier,
  };
}

function emptyFourMShifts() {
  return { shift1: "" as YesNoValue, shift2: "" as YesNoValue };
}

function buildDefaultValues(productionDate?: string): PCRAssemblyFormValues {
  const date = productionDate || getDefaultProductionDateString();
  const shift1 = emptyShiftProduction();
  shift1.startTime = toDatetimeLocal(date, SHIFT_DEFAULT_TIMES.shift1.start);
  shift1.endTime = toDatetimeLocal(date, SHIFT_DEFAULT_TIMES.shift1.end);

  const shift2 = emptyShiftProduction();
  shift2.startTime = toDatetimeLocal(date, SHIFT_DEFAULT_TIMES.shift2.start);
  shift2.endTime = toDatetimeLocal(date, SHIFT_DEFAULT_TIMES.shift2.end, 1);

  return {
    moNo: "",
    creationDate: date,
    productionDate: date,
    productionInstruction: "",
    productionPlanQuantity: "",
    partName: "",
    partNumber: "",
    productionShifts: [shift1, shift2],
    daySummary: {
      startTimeDay: toDatetimeLocal(date, SHIFT_DEFAULT_TIMES.day.start),
      endTimeDay: toDatetimeLocal(date, SHIFT_DEFAULT_TIMES.day.end, 1),
    },
    defectCategories: DEFECT_CATEGORIES.map(() => emptyDefectCategory()),
    defectCategoryLabels: DEFECT_CATEGORIES.map(() => ""),
    defectCategoryResponsible: DEFECT_CATEGORIES.map(
      (category) => DEFECT_CATEGORY_DEFAULT_RESPONSIBLE[category],
    ),
    parts: Array.from({ length: PARTS_COUNT }, (_, index) => buildPartFromCatalog(index)),
    fourM: {
      Man: emptyFourMShifts(),
      Machine: emptyFourMShifts(),
      Method: emptyFourMShifts(),
      Material: emptyFourMShifts(),
    },
    descriptionOfConcessions: "No",
    concessionDetails: "",
    firstArticleContent: "",
    signOffRemarks: "",
    confirmedBy: "",
    approvedBy: "",
    issuedBy: "",
  };
}

function applyShiftPrefill(
  defaults: PCRAssemblyFormValues,
  prefill: PCRAssemblyShiftPrefill,
): PCRAssemblyFormValues {
  const shifts: ShiftProductionRowValues[] = defaults.productionShifts.map((row, index) => {
    if (index === 0) {
      return {
        ...row,
        completedQuantity: prefill.shift1Completed > 0 ? prefill.shift1Completed : ("" as const),
        defectQuantity: prefill.shift1Defect > 0 ? prefill.shift1Defect : ("" as const),
      };
    }
    return {
      ...row,
      completedQuantity: prefill.shift2Completed > 0 ? prefill.shift2Completed : ("" as const),
      defectQuantity: prefill.shift2Defect > 0 ? prefill.shift2Defect : ("" as const),
    };
  });
  return { ...defaults, productionShifts: shifts };
}

function draftStorageKey(formId: string) {
  return `pcr-assembly-draft-${formId}`;
}

function parseOptionalNumber(raw: string | undefined): number | "" {
  if (raw === undefined || raw === "") return "";
  const num = Number(raw);
  return Number.isNaN(num) ? "" : num;
}

function parseYesNo(raw: string | undefined): YesNoValue {
  if (raw === "Yes" || raw === "No") return raw;
  return "";
}

/** Reverse of mapToSubmissionValues: label → form defaults. */
export function hydratePCRAssemblyValues(
  byLabel: Record<string, string>,
): PCRAssemblyFormValues {
  const defaults = buildDefaultValues();
  const get = (label: string, fallbacks: string[] = []) => {
    for (const candidate of [label, ...fallbacks]) {
      if (byLabel[candidate] !== undefined) return byLabel[candidate];
    }
    return undefined;
  };

  const productionShifts = [0, 1].map((shiftIndex) => {
    const process = ASSEMBLY_PROCESSES[shiftIndex]!;
    const base = defaults.productionShifts[shiftIndex] ?? emptyShiftProduction();
    const inspectorRaw =
      get(getProcessFieldLabel(process, "productionInspector")) ?? "";
    const [productionInspector = "", lineNurse = ""] = inspectorRaw
      .split(" / ")
      .map((part) => part.trim());

    return {
      ...base,
      startTime: get(getProcessFieldLabel(process, "startTime")) || base.startTime,
      endTime: get(getProcessFieldLabel(process, "endTime")) || base.endTime,
      breakTimeMinutes: parseOptionalNumber(
        get(getProcessFieldLabel(process, "breakTimeMinutes")),
      ),
      completedQuantity: parseOptionalNumber(
        get(getProcessFieldLabel(process, "completedQuantity")),
      ),
      defectQuantity: parseOptionalNumber(
        get(getProcessFieldLabel(process, "defectQuantity")),
      ),
      productionInspector,
      lineNurse,
      processWorkers: ASSEMBLY_PROCESSES.map(
        (proc) => get(`${proc} — Shift ${shiftIndex + 1} Worker`) ?? "",
      ),
    };
  });

  const concessionsRaw = get(PCR_ASSEMBLY_FIELD_LABELS.descriptionOfConcessions);
  const descriptionOfConcessions: "Yes" | "No" =
    concessionsRaw === "Yes" || concessionsRaw === "No"
      ? concessionsRaw
      : defaults.descriptionOfConcessions;

  return {
    ...defaults,
    moNo: get(PCR_ASSEMBLY_FIELD_LABELS.moNo) ?? defaults.moNo,
    creationDate: get(PCR_ASSEMBLY_FIELD_LABELS.creationDate) || defaults.creationDate,
    productionDate:
      get(PCR_ASSEMBLY_FIELD_LABELS.productionDate) || defaults.productionDate,
    productionInstruction:
      get(PCR_ASSEMBLY_FIELD_LABELS.productionInstruction) ??
      defaults.productionInstruction,
    productionPlanQuantity: parseOptionalNumber(
      get(PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity),
    ),
    partName: get(PCR_ASSEMBLY_FIELD_LABELS.partName) ?? defaults.partName,
    partNumber: get(PCR_ASSEMBLY_FIELD_LABELS.partNumber) ?? defaults.partNumber,
    productionShifts,
    daySummary: {
      startTimeDay:
        get(DAY_SUMMARY_FIELD_LABELS.startTimeDay) || defaults.daySummary.startTimeDay,
      endTimeDay:
        get(DAY_SUMMARY_FIELD_LABELS.endTimeDay) || defaults.daySummary.endTimeDay,
    },
    defectCategories: DEFECT_CATEGORIES.map((category) => ({
      shift1: parseOptionalNumber(get(getDefectCategoryFieldLabel(category, 1))),
      shift2: parseOptionalNumber(get(getDefectCategoryFieldLabel(category, 2))),
    })),
    defectCategoryLabels: defaults.defectCategoryLabels,
    defectCategoryResponsible: defaults.defectCategoryResponsible,
    parts: Array.from({ length: PARTS_COUNT }, (_, index) => {
      const partIndex = index + 1;
      const base = defaults.parts[index] ?? emptyPart();
      const row = { ...base };
      for (const key of PART_FIELD_KEYS) {
        const raw = get(getPartFieldLabel(partIndex, key));
        if (raw === undefined) continue;
        if (key === "quantity" || key === "lossQuantity") {
          row[key] = parseOptionalNumber(raw);
        } else {
          row[key] = raw;
        }
      }
      return row;
    }),
    fourM: {
      Man: {
        shift1: parseYesNo(get(getFourMFieldLabel("Man", 1))),
        shift2: parseYesNo(get(getFourMFieldLabel("Man", 2))),
      },
      Machine: {
        shift1: parseYesNo(get(getFourMFieldLabel("Machine", 1))),
        shift2: parseYesNo(get(getFourMFieldLabel("Machine", 2))),
      },
      Method: {
        shift1: parseYesNo(get(getFourMFieldLabel("Method", 1))),
        shift2: parseYesNo(get(getFourMFieldLabel("Method", 2))),
      },
      Material: {
        shift1: parseYesNo(get(getFourMFieldLabel("Material", 1))),
        shift2: parseYesNo(get(getFourMFieldLabel("Material", 2))),
      },
    },
    descriptionOfConcessions,
    concessionDetails:
      get(PCR_ASSEMBLY_FIELD_LABELS.concessionDetails) ?? defaults.concessionDetails,
    firstArticleContent:
      get(PCR_ASSEMBLY_FIELD_LABELS.firstArticleContent, [
        PCR_ASSEMBLY_LEGACY_FIELD_LABELS.firstArticleContent,
      ]) ?? defaults.firstArticleContent,
    signOffRemarks:
      get(PCR_ASSEMBLY_FIELD_LABELS.signOffRemarks) ?? defaults.signOffRemarks,
    confirmedBy: get(PCR_ASSEMBLY_FIELD_LABELS.confirmedBy) ?? defaults.confirmedBy,
    approvedBy: get(PCR_ASSEMBLY_FIELD_LABELS.approvedBy) ?? defaults.approvedBy,
    issuedBy: get(PCR_ASSEMBLY_FIELD_LABELS.issuedBy) ?? defaults.issuedBy,
  };
}

function toNumber(value: number | string | "" | undefined): number {
  if (value === "" || value === undefined) return 0;
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
}

function displayNumber(value: number): string {
  return value === 0 ? "—" : String(value);
}

export function usePCRAssembly({
  formId,
  formVersionId,
  fields,
  shiftPrefill,
  mode = "create",
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
}: UsePCRAssemblyProps) {
  const router = useRouter();
  const isEditMode = mode === "edit";
  const isViewMode = mode === "view";
  const isHydratedMode = isEditMode || isViewMode;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateSubmissionId, setDuplicateSubmissionId] = useState<string | null>(
    null,
  );
  const skipDuplicateCheckRef = useRef(false);
  const pendingCreateValuesRef = useRef<PCRAssemblyFormValues | null>(null);
  const prefillAppliedRef = useRef(false);

  const fieldIdByLabel = useMemo(
    () => new Map(fields.map((field) => [field.label, field.id])),
    [fields],
  );

  const initialDefaults = useMemo(
    () =>
      isHydratedMode
        ? hydratePCRAssemblyValues(initialValuesByLabel ?? {})
        : buildDefaultValues(),
    [isHydratedMode, initialValuesByLabel],
  );

  const form = useForm<PCRAssemblyFormValues>({
    resolver: zodResolver(pcrAssemblySchema) as Resolver<PCRAssemblyFormValues>,
    defaultValues: initialDefaults,
  });

  const watched = useWatch({ control: form.control });

  const dayTotals = useMemo(() => {
    const shifts = watched.productionShifts ?? [];
    const totalCompleted = shifts.reduce((sum, row) => sum + toNumber(row?.completedQuantity), 0);
    const totalDefect = shifts.reduce((sum, row) => sum + toNumber(row?.defectQuantity), 0);
    return { totalCompleted, totalDefect };
  }, [watched.productionShifts]);

  const defectCategoryTotals = useMemo(() => {
    return (watched.defectCategories ?? []).map((row) => ({
      shift1: toNumber(row?.shift1),
      shift2: toNumber(row?.shift2),
      total: toNumber(row?.shift1) + toNumber(row?.shift2),
    }));
  }, [watched.defectCategories]);

  const showConcessionDetails = watched.descriptionOfConcessions === "Yes";

  const mapToSubmissionValues = useCallback(
    (values: PCRAssemblyFormValues) => {
      const resolveFieldId = (label: string, fallbacks: string[] = []) => {
        for (const candidate of [label, ...fallbacks]) {
          const id = fieldIdByLabel.get(candidate);
          if (id) return id;
        }
        throw new Error(`Field not found: ${label}`);
      };

      const tryFieldId = (label: string, fallbacks: string[] = []): string | null => {
        for (const candidate of [label, ...fallbacks]) {
          const id = fieldIdByLabel.get(candidate);
          if (id) return id;
        }
        return null;
      };

      const pushOptional = (
        target: { fieldId: string; value: string | number | boolean | null }[],
        label: string,
        value: string | number | boolean | null,
        fallbacks: string[] = [],
      ) => {
        const id = tryFieldId(label, fallbacks);
        if (id) target.push({ fieldId: id, value });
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
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.moNo),
          value: serializeOptionalString(values.moNo),
        },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.creationDate),
          value: serializeOptionalString(values.creationDate) || null,
        },
        { fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.productionDate), value: values.productionDate },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.productionInstruction),
          value: serializeOptionalString(values.productionInstruction),
        },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity),
          value: serializeOptionalNumber(values.productionPlanQuantity),
        },
        { fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.partName), value: values.partName },
        { fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.partNumber), value: values.partNumber },
      );

      // Map each shift row to the corresponding process in the DB (process 1 & 2).
      values.productionShifts.forEach((shiftRow, shiftIndex) => {
        const process = ASSEMBLY_PROCESSES[shiftIndex]!;
        const processRow = {
          startTime: shiftRow.startTime,
          endTime: shiftRow.endTime,
          breakTimeMinutes: shiftRow.breakTimeMinutes,
          completedQuantity: shiftRow.completedQuantity,
          defectQuantity: shiftRow.defectQuantity,
          totalCompletedQuantity: shiftRow.completedQuantity,
          totalDefectQuantity: shiftRow.defectQuantity,
          productionInspector: [shiftRow.productionInspector, shiftRow.lineNurse]
            .filter(Boolean)
            .join(" / "),
        };

        for (const key of PROCESS_FIELD_KEYS) {
          if (key === "numberOfWorkers") continue;
          const val = processRow[key as Exclude<ProcessFieldKey, "numberOfWorkers">];
          const label = getProcessFieldLabel(process, key as ProcessFieldKey);
          submissionValues.push({
            fieldId: resolveFieldId(label),
            value:
              typeof val === "number"
                ? val
                : val === ""
                  ? null
                  : (val as string) || null,
          });
        }
      });

      // Process column worker names per shift.
      values.productionShifts.forEach((shiftRow, shiftIndex) => {
        shiftRow.processWorkers.forEach((worker, processIndex) => {
          if (!worker?.trim()) return;
          const process = ASSEMBLY_PROCESSES[processIndex]!;
          pushOptional(
            submissionValues,
            `${process} — Shift ${shiftIndex + 1} Worker`,
            worker.trim(),
          );
        });
      });

      pushOptional(
        submissionValues,
        DAY_SUMMARY_FIELD_LABELS.totalCompleted,
        dayTotals.totalCompleted,
      );
      pushOptional(
        submissionValues,
        DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
        dayTotals.totalDefect,
      );
      pushOptional(
        submissionValues,
        DAY_SUMMARY_FIELD_LABELS.startTimeDay,
        serializeOptionalString(values.daySummary.startTimeDay),
      );
      pushOptional(
        submissionValues,
        DAY_SUMMARY_FIELD_LABELS.endTimeDay,
        serializeOptionalString(values.daySummary.endTimeDay),
      );

      values.defectCategories.forEach((row, index) => {
        const category = DEFECT_CATEGORIES[index]!;
        for (const shiftIndex of [1, 2] as const) {
          const shiftKey = shiftIndex === 1 ? "shift1" : "shift2";
          const val = row[shiftKey];
          const label = getDefectCategoryFieldLabel(category, shiftIndex);
          pushOptional(submissionValues, label, serializeOptionalNumber(val));
        }
      });

      values.parts.forEach((row, index) => {
        const partIndex = index + 1;
        for (const key of PART_FIELD_KEYS) {
          const val = row[key as PartFieldKey];
          const label = getPartFieldLabel(partIndex, key as PartFieldKey);
          submissionValues.push({
            fieldId: resolveFieldId(label),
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
        for (const shiftKey of ["shift1", "shift2"] as const) {
          const shiftIndex = shiftKey === "shift1" ? 1 : 2;
          const label = getFourMFieldLabel(item, shiftIndex);
          const val = values.fourM[item][shiftKey];
          submissionValues.push({
            fieldId: resolveFieldId(label),
            value: val || null,
          });
        }
      }

      submissionValues.push(
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.descriptionOfConcessions),
          value: values.descriptionOfConcessions,
        },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.concessionDetails),
          value: showConcessionDetails
            ? serializeOptionalString(values.concessionDetails)
            : null,
        },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.firstArticleContent, [
            PCR_ASSEMBLY_LEGACY_FIELD_LABELS.firstArticleContent,
          ]),
          value: serializeOptionalString(values.firstArticleContent),
        },
      );

      pushOptional(
        submissionValues,
        PCR_ASSEMBLY_FIELD_LABELS.signOffRemarks,
        serializeOptionalString(values.signOffRemarks),
      );

      submissionValues.push(
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.confirmedBy),
          value: serializeOptionalString(values.confirmedBy),
        },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.approvedBy),
          value: serializeOptionalString(values.approvedBy),
        },
        {
          fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.issuedBy),
          value: serializeOptionalString(values.issuedBy),
        },
      );

      return submissionValues;
    },
    [fieldIdByLabel, showConcessionDetails, dayTotals],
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
    async (values: PCRAssemblyFormValues) => {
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
      toast.success(`${PCR_ASSEMBLY_FORM_NAME} submitted successfully`);
    },
    [formId, formVersionId, mapToSubmissionValues],
  );

  const handleSubmit = form.handleSubmit(async (values) => {
    if (isViewMode) return;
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
        });

        if (!result.success) {
          toast.error(result.error ?? "Update failed");
          return;
        }

        toast.success("Record updated");
        router.push(backHref ?? `/records/${submissionId}`);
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
    prefillAppliedRef.current = false;
  }, [form]);

  useEffect(() => {
    if (isHydratedMode) return;
    const defaults = buildDefaultValues();
    try {
      const saved = localStorage.getItem(draftStorageKey(formId));
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<PCRAssemblyFormValues> & {
          processes?: unknown;
          defectCategories?: { shift1?: number | ""; shift2?: number | ""; shift3?: number | "" }[];
          fourM?: Record<string, { shift1?: YesNoValue; shift2?: YesNoValue; shift3?: YesNoValue }>;
        };

        const migratedShifts =
          parsed.productionShifts ??
          (Array.isArray(parsed.processes)
            ? (parsed.processes as ShiftProductionRowValues[]).slice(0, 2).map((row) => ({
                ...emptyShiftProduction(),
                ...row,
                processWorkers:
                  row?.processWorkers ??
                  ASSEMBLY_PROCESSES.map((_, j) => {
                    const legacy = (
                      row as { processQuantities?: (number | string | "")[] }
                    )?.processQuantities?.[j];
                    return legacy !== undefined && legacy !== "" ? String(legacy) : "";
                  }),
              }))
            : defaults.productionShifts);

        form.reset({
          ...defaults,
          ...parsed,
          productionShifts: [0, 1].map((i) => ({
            ...emptyShiftProduction(),
            ...migratedShifts[i],
            processWorkers: ASSEMBLY_PROCESSES.map(
              (_, j) => migratedShifts[i]?.processWorkers?.[j] ?? "",
            ),
          })),
          daySummary: { ...defaults.daySummary, ...parsed.daySummary },
          defectCategories: DEFECT_CATEGORIES.map((_, i) => ({
            ...emptyDefectCategory(),
            shift1: parsed.defectCategories?.[i]?.shift1 ?? "",
            shift2: parsed.defectCategories?.[i]?.shift2 ?? "",
          })),
          defectCategoryLabels: DEFECT_CATEGORIES.map(
            (_, i) => parsed.defectCategoryLabels?.[i] ?? "",
          ),
          defectCategoryResponsible: DEFECT_CATEGORIES.map((category, i) => {
            const saved = parsed.defectCategoryResponsible?.[i];
            if (
              saved &&
              DEFECT_RESPONSIBLE_OPTIONS.includes(
                saved as (typeof DEFECT_RESPONSIBLE_OPTIONS)[number],
              )
            ) {
              return saved as (typeof DEFECT_RESPONSIBLE_OPTIONS)[number];
            }
            return DEFECT_CATEGORY_DEFAULT_RESPONSIBLE[category];
          }),
          parts: Array.from({ length: PARTS_COUNT }, (_, i) => ({
            ...emptyPart(),
            ...parsed.parts?.[i],
          })),
          fourM: {
            Man: {
              ...emptyFourMShifts(),
              shift1: parsed.fourM?.Man?.shift1 ?? "",
              shift2: parsed.fourM?.Man?.shift2 ?? "",
            },
            Machine: {
              ...emptyFourMShifts(),
              shift1: parsed.fourM?.Machine?.shift1 ?? "",
              shift2: parsed.fourM?.Machine?.shift2 ?? "",
            },
            Method: {
              ...emptyFourMShifts(),
              shift1: parsed.fourM?.Method?.shift1 ?? "",
              shift2: parsed.fourM?.Method?.shift2 ?? "",
            },
            Material: {
              ...emptyFourMShifts(),
              shift1: parsed.fourM?.Material?.shift1 ?? "",
              shift2: parsed.fourM?.Material?.shift2 ?? "",
            },
          },
          firstArticleContent:
            typeof parsed.firstArticleContent === "string"
              ? parsed.firstArticleContent
              : parsed.firstArticleContent === "Yes" || parsed.firstArticleContent === "No"
                ? parsed.firstArticleContent
                : "",
        });
        return;
      }
    } catch {
      // ignore corrupt draft
    }

    if (shiftPrefill && !prefillAppliedRef.current) {
      form.reset(applyShiftPrefill(defaults, shiftPrefill));
      prefillAppliedRef.current = true;
    }
  }, [form, formId, shiftPrefill, isHydratedMode]);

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

  return {
    form,
    dayTotals,
    displayNumber,
    defectCategoryTotals,
    showConcessionDetails,
    hasShiftPrefill: Boolean(shiftPrefill) && !isHydratedMode,
    isSubmitting,
    isSuccess,
    isEditMode,
    isViewMode,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
  };
}
