export const PCR_ASSEMBLY_FORM_NAME = "Production Control Record (Assembly)";

export const PCR_ASSEMBLY_FILL_PATH = (formId: string) =>
  `/forms/${formId}/fill/production-control-record-assembly`;

export const ASSEMBLY_PROCESSES = [
  "PWB Press & Reflector",
  "Reflector Hand Press",
  "Range/Inspection",
  "Range Hand Force",
  "Visual Inspection",
] as const;

export const DEFECT_CATEGORIES = [
  "Finished Goods with defect due to defective/faulty process",
  "Finished Goods/Conformity process",
  "Mis-assembly",
  "Incomplete Parts",
  "Molding/Evaporation/Position",
  "Excess Glue",
  "Lighting NG",
  "Air Leak NG",
  "Others 1",
  "Others 2",
  "Lens",
  "Reflector",
  "Housing",
  "Extension",
  "Others 3",
  "Others 4",
  "Others 5",
  "Bulb",
  "Cord CP",
  "PWB",
  "Others 6",
  "Others 7",
] as const;

export const DEFECT_RESPONSIBLE_OPTIONS = [
  "Production Assembly",
  "Parts Manufacturing",
  "Procurement",
] as const;

export type DefectResponsibleOption = (typeof DEFECT_RESPONSIBLE_OPTIONS)[number];

/** Default responsible section per defect row (matches physical form groupings). */
export const DEFECT_CATEGORY_DEFAULT_RESPONSIBLE: Record<
  (typeof DEFECT_CATEGORIES)[number],
  DefectResponsibleOption
> = {
  "Finished Goods with defect due to defective/faulty process": "Parts Manufacturing",
  "Finished Goods/Conformity process": "Parts Manufacturing",
  "Mis-assembly": "Production Assembly",
  "Incomplete Parts": "Production Assembly",
  "Molding/Evaporation/Position": "Production Assembly",
  "Excess Glue": "Production Assembly",
  "Lighting NG": "Production Assembly",
  "Air Leak NG": "Production Assembly",
  "Others 1": "Production Assembly",
  "Others 2": "Production Assembly",
  "Lens": "Production Assembly",
  "Reflector": "Production Assembly",
  "Housing": "Production Assembly",
  "Extension": "Production Assembly",
  "Others 3": "Production Assembly",
  "Others 4": "Production Assembly",
  "Others 5": "Production Assembly",
  "Bulb": "Procurement",
  "Cord CP": "Procurement",
  "PWB": "Production Assembly",
  "Others 6": "Production Assembly",
  "Others 7": "Production Assembly",
};

/** @deprecated Use DEFECT_CATEGORY_DEFAULT_RESPONSIBLE */
export const DEFECT_CATEGORY_RESPONSIBLE = DEFECT_CATEGORY_DEFAULT_RESPONSIBLE;

export function isCustomDefectCategoryLabel(label: (typeof DEFECT_CATEGORIES)[number]): boolean {
  return label.startsWith("Others ");
}

export const FOURM_ITEMS = ["Man", "Machine", "Method", "Material"] as const;
export const SHIFTS = ["Shift 1", "Shift 2"] as const;
export const SHIFT_INDICES = [1, 2] as const;
export type ShiftIndex = (typeof SHIFT_INDICES)[number];
export const PARTS_COUNT = 23;

export const YES_NO_VALUES = ["Yes", "No"] as const;
export type YesNoValue = (typeof YES_NO_VALUES)[number] | "";

export const PROCESS_FIELD_SUFFIXES = [
  "Number of Workers",
  "Start Time",
  "End Time",
  "Break Time (minutes)",
  "Completed Quantity",
  "Defect Quantity",
  "Total Completed Quantity",
  "Total Defect Quantity",
  "Production Inspector",
] as const;

export type ProcessFieldKey =
  | "numberOfWorkers"
  | "startTime"
  | "endTime"
  | "breakTimeMinutes"
  | "completedQuantity"
  | "defectQuantity"
  | "totalCompletedQuantity"
  | "totalDefectQuantity"
  | "productionInspector";

export const PROCESS_FIELD_KEYS: ProcessFieldKey[] = [
  "numberOfWorkers",
  "startTime",
  "endTime",
  "breakTimeMinutes",
  "completedQuantity",
  "defectQuantity",
  "totalCompletedQuantity",
  "totalDefectQuantity",
  "productionInspector",
];

const PROCESS_KEY_TO_SUFFIX: Record<ProcessFieldKey, (typeof PROCESS_FIELD_SUFFIXES)[number]> =
  {
    numberOfWorkers: "Number of Workers",
    startTime: "Start Time",
    endTime: "End Time",
    breakTimeMinutes: "Break Time (minutes)",
    completedQuantity: "Completed Quantity",
    defectQuantity: "Defect Quantity",
    totalCompletedQuantity: "Total Completed Quantity",
    totalDefectQuantity: "Total Defect Quantity",
    productionInspector: "Production Inspector",
  };

export const PART_FIELD_SUFFIXES = [
  "Part Name",
  "Part Number",
  "Quantity",
  "Loss Quantity",
  "Supplier",
  "Start Lot No.",
  "Middle Lot No.",
  "End Lot No.",
  "Regarding Marking (Bulb Rating)",
] as const;

export type PartFieldKey =
  | "partName"
  | "partNumber"
  | "quantity"
  | "lossQuantity"
  | "supplier"
  | "startLotNo"
  | "middleLotNo"
  | "endLotNo"
  | "regardingMarking";

export const PART_FIELD_KEYS: PartFieldKey[] = [
  "partName",
  "partNumber",
  "quantity",
  "lossQuantity",
  "supplier",
  "startLotNo",
  "middleLotNo",
  "endLotNo",
  "regardingMarking",
];

const PART_KEY_TO_SUFFIX: Record<PartFieldKey, (typeof PART_FIELD_SUFFIXES)[number]> = {
  partName: "Part Name",
  partNumber: "Part Number",
  quantity: "Quantity",
  lossQuantity: "Loss Quantity",
  supplier: "Supplier",
  startLotNo: "Start Lot No.",
  middleLotNo: "Middle Lot No.",
  endLotNo: "End Lot No.",
  regardingMarking: "Regarding Marking (Bulb Rating)",
};

export const PCR_ASSEMBLY_FIELD_LABELS = {
  moNo: "M.O. No.",
  creationDate: "Creation Date",
  productionDate: "Production Date",
  productionInstruction: "Production Instruction",
  productionPlanQuantity: "Production Plan Quantity",
  partName: "Part Name",
  partNumber: "Part Number",
  descriptionOfConcessions: "Description of Concessions",
  concessionDetails: "Concession Details",
  firstArticleContent: "First Article Content (when there is 4M Change)",
  signOffRemarks: "Sign-off Remarks",
  confirmedBy: "Confirmed By (Supervisor)",
  approvedBy: "Approved By (Manager)",
  issuedBy: "Issued By (Supervisor/Group Head)",
} as const;

/** Labels stored in DB before field renames — used for submit fallbacks and seed migrations. */
export const PCR_ASSEMBLY_LEGACY_FIELD_LABELS = {
  firstArticleContent: "First Article Content (when 4M Change)",
} as const;

export function getProcessFieldLabel(
  process: (typeof ASSEMBLY_PROCESSES)[number],
  key: ProcessFieldKey,
): string {
  return `${process} ${PROCESS_KEY_TO_SUFFIX[key]}`;
}

export function getDefectCategoryFieldLabel(
  category: (typeof DEFECT_CATEGORIES)[number],
  shiftIndex: ShiftIndex,
): string {
  return `${category} — Shift ${shiftIndex}`;
}

export function getPartFieldLabel(partIndex: number, key: PartFieldKey): string {
  return `Part ${partIndex} ${PART_KEY_TO_SUFFIX[key]}`;
}

export function getFourMFieldLabel(
  item: (typeof FOURM_ITEMS)[number],
  shiftIndex: ShiftIndex,
): string {
  return `4M — ${item} — Shift ${shiftIndex}`;
}

export const DAY_SUMMARY_FIELD_LABELS = {
  totalCompleted: "Total Completed (Day)",
  totalDefectQuantity: "Total Defect Quantity (Day)",
  startTimeDay: "Start Time (Day)",
  endTimeDay: "End Time (Day)",
} as const;

export const FOURM_REMINDER_TEXT =
  "*If YES, issue a 4M change point control sheet";

/** Default shift times (HH:mm). Day summary uses datetime-local with production date. */
export const SHIFT_DEFAULT_TIMES = {
  shift1: { start: "06:15", end: "18:00" },
  shift2: { start: "18:00", end: "06:00" },
  day: { start: "06:15", end: "06:00" },
} as const;
