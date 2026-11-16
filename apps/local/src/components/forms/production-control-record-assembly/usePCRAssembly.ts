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
import { getPcrLinePrefillAction } from "@/lib/actions/assembly-companion.actions";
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
import { sumLiveQuantities, wholeQuantityField } from "@/lib/quantities/whole-quantity";
import {
  PCR_DEFECT_REFRESH_UNAVAILABLE,
  PCR_SHIFT_DEFECT_PATHS,
  PCR_SHIFT_GOOD_PATHS,
  automaticShiftDefectAssignments,
  automaticShiftGoodAssignments,
  pcrDefectRefreshDialog,
  pcrDefectRefreshFromLine,
  type PcrDefectRefreshPrompt,
  type PcrDefectRefreshSource,
} from "@/lib/assembly/pcr-defect-refresh";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";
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
import { pcrShiftGoodQuantities } from "@/lib/assembly/pcr-production-summary";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";
import {
  isPcrDraftForDay,
  withoutShiftTotals,
} from "@/components/forms/production-control-record-assembly/pcr-draft";

const yesNoOptional = z.enum(["Yes", "No", ""]).optional();
const yesNoRequired = z.enum(["Yes", "No"], { error: "Please select Yes or No" });

/** Quantities are whole-number counts; Break Time (minutes) may be a decimal. */
const shiftProductionSchema = z.object({
  completedQuantity: wholeQuantityField,
  defectQuantity: wholeQuantityField,
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  processWorkers: z.array(z.string()).length(ASSEMBLY_PROCESSES.length),
  productionInspector: z.string().optional(),
  lineNurse: z.string().optional(),
  breakTimeMinutes: optionalNumber,
});

const defectCategorySchema = z.object({
  shift1: wholeQuantityField,
  shift2: wholeQuantityField,
});

const partFieldSchema = z.object({
  partName: z.string().optional(),
  partNumber: z.string().optional(),
  quantity: wholeQuantityField,
  lossQuantity: wholeQuantityField,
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

export const pcrAssemblySchema = z.object({
  moNo: z.string().optional(),
  creationDate: z.string().optional(),
  productionDate: z.string().min(1, "Production Date is required"),
  productionInstruction: z.string().optional(),
  productionPlanQuantity: wholeQuantityField,
  partName: z.string().optional(),
  partNumber: z.string().optional(),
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

export type PcrSubmissionValue = { fieldId: string; value: string | number | boolean | null };

export type PcrWorkflowProps = {
  /**
   * Shared PCR (Assembly page): identifies the prefill source line. When it changes in
   * create mode, the four shift fields are refilled from `shiftPrefill` (empty when null).
   */
  prefillSourceKey?: string;
  /** Replaces the default create path; resolves true when the local draft can be cleared. */
  onCreate?: (values: PcrSubmissionValue[]) => Promise<boolean>;
  /** Edit mode: stay in place after saving instead of navigating to Records. */
  onSaved?: () => void;
  /** Create mode: restore and autosave a local draft on this device (default true). */
  persistDraft?: boolean;
  /**
   * Canonical PMB for this PCR's production day and source line.
   * Omitted on a read-only view. `sourceLineKey: undefined` means the source was never recorded.
   */
  defectRefreshSource?: PcrDefectRefreshSource | null;
  /**
   * False while this form's tab is hidden. Defect totals reload when it becomes true.
   * Standalone pages omit it and stay active.
   */
  active?: boolean;
  /**
   * Assembly tabs only. Bringing the PCR tab forward reloads shift defect inputs.
   * A record page leaves those inputs alone until Refresh defect totals is confirmed.
   */
  syncShiftDefectsOnActivate?: boolean;
};

type UsePCRAssemblyProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  shiftPrefill?: PCRAssemblyShiftPrefill | null;
} & DedicatedFormEditProps &
  PcrWorkflowProps;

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
  const { shift1Good, shift2Good } = pcrShiftGoodQuantities(prefill);
  const shifts: ShiftProductionRowValues[] = defaults.productionShifts.map((row, index) => {
    if (index === 0) {
      return {
        ...row,
        completedQuantity: prefillNumber(shift1Good),
        defectQuantity: prefillNumber(prefill.shift1Defect),
      };
    }
    return {
      ...row,
      completedQuantity: prefillNumber(shift2Good),
      defectQuantity: prefillNumber(prefill.shift2Defect),
    };
  });
  return { ...defaults, productionShifts: shifts };
}

function prefillNumber(value: number | undefined): number | "" {
  return value !== undefined && value > 0 ? value : "";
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

/** Live totals are `""` while one of their quantities is not a whole number. */
function displayNumber(value: number | ""): string {
  return value === 0 || value === "" ? "—" : String(value);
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
  pmbMetadata,
  backHref,
  statusOverride,
  expectedUpdatedAt,
  prefillSourceKey,
  onCreate,
  onSaved,
  persistDraft = true,
  defectRefreshSource = null,
  active = true,
  syncShiftDefectsOnActivate = false,
}: UsePCRAssemblyProps) {
  const router = useRouter();
  const isEditMode = mode === "edit";
  const isViewMode = mode === "view";
  const isHydratedMode = isEditMode || isViewMode;
  const isSharedWorkflow = prefillSourceKey !== undefined || Boolean(onCreate);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [defectRefreshDialog, setDefectRefreshDialog] = useState<PcrDefectRefreshPrompt | null>(
    null,
  );
  const [defectRefreshBusy, setDefectRefreshBusy] = useState(false);
  /** Authoritative PMB Actual/Defective shift totals for the Production Summary table. */
  const [pmbShiftPrefill, setPmbShiftPrefill] = useState<PCRAssemblyShiftPrefill | null>(
    shiftPrefill ?? null,
  );
  const [duplicateSubmissionId, setDuplicateSubmissionId] = useState<string | null>(
    null,
  );
  const skipDuplicateCheckRef = useRef(false);
  const pendingCreateValuesRef = useRef<PCRAssemblyFormValues | null>(null);
  const prefillAppliedRef = useRef(false);
  const restoreAttemptedRef = useRef(false);
  const draftRestoredRef = useRef(false);
  /** A restored draft whose shift totals win over the first source line's prefill. */
  const draftKeepsShiftTotalsRef = useRef(false);
  const [draftKeptOverPrefill, setDraftKeptOverPrefill] = useState(false);
  const initialPrefillSourceKeyRef = useRef(prefillSourceKey);
  const appliedSourceKeyRef = useRef<string | undefined>(undefined);
  /** Defect quantities last written by prefill or a refresh, one entry per shift. */
  const lastAppliedDefectRef = useRef<[number | "" | undefined, number | "" | undefined]>([
    undefined,
    undefined,
  ]);
  /** Good quantities last written by prefill or a tab-activation refresh. */
  const lastAppliedGoodRef = useRef<[number | "" | undefined, number | "" | undefined]>([
    undefined,
    undefined,
  ]);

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
  const dirtyProductionShifts = form.formState.dirtyFields.productionShifts;
  const shiftDefectDirtyRef = useRef<[boolean, boolean]>([false, false]);
  shiftDefectDirtyRef.current = [
    Boolean(dirtyProductionShifts?.[0]?.defectQuantity),
    Boolean(dirtyProductionShifts?.[1]?.defectQuantity),
  ];
  const shiftGoodDirtyRef = useRef<[boolean, boolean]>([false, false]);
  shiftGoodDirtyRef.current = [
    Boolean(dirtyProductionShifts?.[0]?.completedQuantity),
    Boolean(dirtyProductionShifts?.[1]?.completedQuantity),
  ];

  const watched = useWatch({ control: form.control });

  const dayTotals = useMemo(() => {
    const shifts = watched.productionShifts ?? [];
    const totalCompleted = sumLiveQuantities(shifts.map((row) => row?.completedQuantity));
    const totalDefect = sumLiveQuantities(shifts.map((row) => row?.defectQuantity));
    return { totalCompleted, totalDefect };
  }, [watched.productionShifts]);

  const defectCategoryTotals = useMemo(() => {
    return (watched.defectCategories ?? []).map((row) => ({
      total: sumLiveQuantities([row?.shift1, row?.shift2]),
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
        { fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.partName), value: values.partName ?? "" },
        { fieldId: resolveFieldId(PCR_ASSEMBLY_FIELD_LABELS.partNumber), value: values.partNumber ?? "" },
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
      if (onCreate) {
        const created = await onCreate(submissionValues);
        if (created) {
          localStorage.removeItem(draftStorageKey(formId));
          markFormSubmittedInSession(formId);
          notifyAssemblyPacketRefresh();
        }
        return;
      }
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
    [formId, formVersionId, mapToSubmissionValues, onCreate],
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
          ...(initialStatus ? { baseStatus: initialStatus as SubmissionStatus } : {}),
          values: submissionValues,
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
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

      if (!skipDuplicateCheckRef.current && !onCreate) {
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
    if (isHydratedMode || draftRestoredRef.current) return;
    const defaults = buildDefaultValues();
    try {
      // Restore once: re-running after a source-line change would drop recent typing.
      const saved =
        restoreAttemptedRef.current || !persistDraft
          ? null
          : localStorage.getItem(draftStorageKey(formId));
      restoreAttemptedRef.current = true;
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<PCRAssemblyFormValues> & {
          processes?: unknown;
          defectCategories?: { shift1?: number | ""; shift2?: number | ""; shift3?: number | "" }[];
          fourM?: Record<string, { shift1?: YesNoValue; shift2?: YesNoValue; shift3?: YesNoValue }>;
        };
        if (!isPcrDraftForDay(parsed, defaults.productionDate)) {
          localStorage.removeItem(draftStorageKey(formId));
          throw new Error("stale draft");
        }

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

        const restoredShifts = [0, 1].map((i) => ({
          ...emptyShiftProduction(),
          ...migratedShifts[i],
          processWorkers: ASSEMBLY_PROCESSES.map(
            (_, j) => migratedShifts[i]?.processWorkers?.[j] ?? "",
          ),
        }));
        const lineChosenAtRestore = initialPrefillSourceKeyRef.current !== undefined;
        form.reset({
          ...defaults,
          ...parsed,
          productionDate: defaults.productionDate,
          productionShifts:
            isSharedWorkflow && !lineChosenAtRestore
              ? withoutShiftTotals(restoredShifts)
              : restoredShifts,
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
        draftKeepsShiftTotalsRef.current = !isSharedWorkflow || lineChosenAtRestore;
        draftRestoredRef.current = true;
        return;
      }
    } catch {
      // ignore corrupt or stale draft
    }

    if (isSharedWorkflow) return;
    if (shiftPrefill && !prefillAppliedRef.current) {
      form.reset(applyShiftPrefill(defaults, shiftPrefill));
      prefillAppliedRef.current = true;
    }
  }, [form, formId, shiftPrefill, isHydratedMode, isSharedWorkflow, persistDraft]);

  // Shared PCR: fill the four shift fields from the chosen source line's PMB. A draft
  // restored with the line already chosen keeps its own values until the user picks a
  // different line.
  useEffect(() => {
    if (isHydratedMode || prefillSourceKey === undefined) return;
    const previousKey = appliedSourceKeyRef.current;
    if (previousKey === prefillSourceKey) return;
    appliedSourceKeyRef.current = prefillSourceKey;
    if (previousKey === undefined && draftKeepsShiftTotalsRef.current) {
      setDraftKeptOverPrefill(true);
      return;
    }
    setDraftKeptOverPrefill(false);
    const goods = shiftPrefill ? pcrShiftGoodQuantities(shiftPrefill) : null;
    const rows: [number | undefined, number | undefined][] = [
      [goods?.shift1Good, shiftPrefill?.shift1Defect],
      [goods?.shift2Good, shiftPrefill?.shift2Defect],
    ];
    rows.forEach(([good, defect], shiftIndex) => {
      form.setValue(
        `productionShifts.${shiftIndex}.completedQuantity`,
        prefillNumber(good),
        { shouldDirty: true },
      );
      form.setValue(`productionShifts.${shiftIndex}.defectQuantity`, prefillNumber(defect), {
        shouldDirty: true,
      });
    });
    lastAppliedGoodRef.current = [
      prefillNumber(goods?.shift1Good),
      prefillNumber(goods?.shift2Good),
    ];
    lastAppliedDefectRef.current = [
      prefillNumber(shiftPrefill?.shift1Defect),
      prefillNumber(shiftPrefill?.shift2Defect),
    ];
  }, [form, isHydratedMode, prefillSourceKey, shiftPrefill]);

  useEffect(() => {
    if (isHydratedMode || !pmbMetadata) return;
    form.setValue("partName", pmbMetadata.applied.partName, { shouldDirty: false });
    form.setValue("partNumber", pmbMetadata.applied.partNo, { shouldDirty: false });
  }, [form, isHydratedMode, pmbMetadata]);

  useEffect(() => {
    if (isHydratedMode || !persistDraft) return;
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
  }, [form, formId, isHydratedMode, persistDraft]);

  useEffect(() => {
    setPmbShiftPrefill(shiftPrefill ?? null);
  }, [shiftPrefill]);

  const refreshDayKey = defectRefreshSource?.productionDayKey;
  const refreshLineKey = defectRefreshSource?.sourceLineKey;
  const wasActiveRef = useRef(false);
  // When this tab is shown, reload PMB totals for the Production Summary. Optionally
  // also rewrite eligible Good Quantity and defect inputs (draft / user edits preserved).
  useEffect(() => {
    if (!active) {
      wasActiveRef.current = false;
      return;
    }
    if (wasActiveRef.current) return;
    if (refreshDayKey === undefined || refreshLineKey === undefined) return;
    wasActiveRef.current = true;
    let cancelled = false;
    void getPcrLinePrefillAction(refreshLineKey, refreshDayKey).then((result) => {
      if (cancelled || !result.success) return;
      setPmbShiftPrefill(result.data.prefill);
      if (!syncShiftDefectsOnActivate) return;
      if (draftRestoredRef.current || draftKeepsShiftTotalsRef.current) return;
      const decision = pcrDefectRefreshFromLine(refreshLineKey, result.data);
      if (!decision.available || !result.data.prefill) return;
      const shifts = form.getValues("productionShifts");
      const goods = pcrShiftGoodQuantities(result.data.prefill);
      const [good1Dirty, good2Dirty] = shiftGoodDirtyRef.current;
      const goodAssignments = automaticShiftGoodAssignments({
        active: true,
        sourceLineKey: refreshLineKey,
        goods,
        preserveUnsavedGoods: false,
        shifts: [
          {
            dirty: good1Dirty,
            current: shifts[0]?.completedQuantity,
            lastApplied: lastAppliedGoodRef.current[0],
          },
          {
            dirty: good2Dirty,
            current: shifts[1]?.completedQuantity,
            lastApplied: lastAppliedGoodRef.current[1],
          },
        ],
      });
      const appliedGoods = [...lastAppliedGoodRef.current] as [
        number | "" | undefined,
        number | "" | undefined,
      ];
      for (const assignment of goodAssignments) {
        form.setValue(assignment.path, assignment.value, { shouldDirty: false });
        const index = PCR_SHIFT_GOOD_PATHS.indexOf(assignment.path);
        if (index === 0 || index === 1) appliedGoods[index] = assignment.value;
      }
      lastAppliedGoodRef.current = appliedGoods;

      const [shift1Dirty, shift2Dirty] = shiftDefectDirtyRef.current;
      const assignments = automaticShiftDefectAssignments({
        active: true,
        sourceLineKey: refreshLineKey,
        totals: decision.totals,
        preserveUnsavedDefects: false,
        shifts: [
          {
            dirty: shift1Dirty,
            current: shifts[0]?.defectQuantity,
            lastApplied: lastAppliedDefectRef.current[0],
          },
          {
            dirty: shift2Dirty,
            current: shifts[1]?.defectQuantity,
            lastApplied: lastAppliedDefectRef.current[1],
          },
        ],
      });
      const applied = [...lastAppliedDefectRef.current] as [
        number | "" | undefined,
        number | "" | undefined,
      ];
      for (const assignment of assignments) {
        form.setValue(assignment.path, assignment.value, { shouldDirty: false });
        const index = PCR_SHIFT_DEFECT_PATHS.indexOf(assignment.path);
        if (index === 0 || index === 1) applied[index] = assignment.value;
      }
      lastAppliedDefectRef.current = applied;
    });
    return () => {
      cancelled = true;
      wasActiveRef.current = false;
    };
  }, [active, form, refreshDayKey, refreshLineKey, syncShiftDefectsOnActivate]);

  const requestDefectRefresh = useCallback(async () => {
    if (!defectRefreshSource || defectRefreshBusy) return;
    if (defectRefreshSource.sourceLineKey === undefined) {
      setDefectRefreshDialog({
        canApply: false,
        message: PCR_DEFECT_REFRESH_UNAVAILABLE,
      });
      return;
    }
    setDefectRefreshBusy(true);
    try {
      const result = await getPcrLinePrefillAction(
        defectRefreshSource.sourceLineKey,
        defectRefreshSource.productionDayKey,
      );
      if (!result.success) {
        setDefectRefreshDialog({
          canApply: false,
          message: result.error || PCR_DEFECT_REFRESH_UNAVAILABLE,
        });
        return;
      }
      setPmbShiftPrefill(result.data.prefill);
      const shifts = form.getValues("productionShifts");
      setDefectRefreshDialog(
        pcrDefectRefreshDialog({
          decision: pcrDefectRefreshFromLine(defectRefreshSource.sourceLineKey, result.data),
          sourceLineLabel: describeLine(defectRefreshSource.sourceLineKey),
          currentShift1: shifts[0]?.defectQuantity,
          currentShift2: shifts[1]?.defectQuantity,
        }),
      );
    } finally {
      setDefectRefreshBusy(false);
    }
  }, [defectRefreshBusy, defectRefreshSource, form]);

  const confirmDefectRefresh = useCallback(() => {
    if (!defectRefreshDialog?.canApply) return;
    const applied = [...lastAppliedDefectRef.current] as [
      number | "" | undefined,
      number | "" | undefined,
    ];
    for (const assignment of defectRefreshDialog.assignments) {
      form.setValue(assignment.path, assignment.value, { shouldDirty: true });
      const index = PCR_SHIFT_DEFECT_PATHS.indexOf(assignment.path);
      if (index === 0 || index === 1) applied[index] = assignment.value;
    }
    lastAppliedDefectRef.current = applied;
    setDefectRefreshDialog(null);
  }, [defectRefreshDialog, form]);

  const dismissDefectRefresh = useCallback(() => {
    setDefectRefreshDialog(null);
  }, []);

  return {
    form,
    dayTotals,
    displayNumber,
    defectCategoryTotals,
    showConcessionDetails,
    hasShiftPrefill: Boolean(shiftPrefill) && !isHydratedMode && !isSharedWorkflow,
    draftKeptOverPrefill,
    pmbShiftPrefill,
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
    defectRefreshDialog,
    defectRefreshBusy,
    requestDefectRefresh,
    confirmDefectRefresh,
    dismissDefectRefresh,
  };
}
