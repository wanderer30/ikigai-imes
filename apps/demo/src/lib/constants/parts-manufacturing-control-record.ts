export const PMCR_FORM_NAME = "Parts Manufacturing Control Record (Molding)";

export const SHIFTS = ["Shift 1", "Shift 2", "Shift 3"] as const;

export const MATERIALS = ["Material 1", "Material 2", "Material 3"] as const;

export const FOURM_ITEMS = ["Man", "Machine", "Method", "Material"] as const;

export const YES_NO_VALUES = ["Yes", "No"] as const;

export type YesNoValue = (typeof YES_NO_VALUES)[number] | "";

export const SHIFT_FIELD_SUFFIXES = [
  "Production Operator",
  "Technician",
  "Start Time",
  "End Time",
  "Setup Time (min)",
  "Loss Time (min)",
  "Break Time (min)",
  "Shots Count",
  "OK Quantity",
  "Defect Quantity",
  "Molding Temp Start (°C)",
  "Molding Temp End (°C)",
  "Standard Molding Temp (°C)",
] as const;

export type ShiftFieldKey =
  | "productionOperator"
  | "technician"
  | "startTime"
  | "endTime"
  | "setupTime"
  | "lossTime"
  | "breakTime"
  | "shotsCount"
  | "okQuantity"
  | "defectQuantity"
  | "moldingTempStart"
  | "moldingTempEnd"
  | "standardMoldingTemp";

export const SHIFT_FIELD_KEYS: ShiftFieldKey[] = [
  "productionOperator",
  "technician",
  "startTime",
  "endTime",
  "setupTime",
  "lossTime",
  "breakTime",
  "shotsCount",
  "okQuantity",
  "defectQuantity",
  "moldingTempStart",
  "moldingTempEnd",
  "standardMoldingTemp",
];

const SHIFT_KEY_TO_SUFFIX: Record<ShiftFieldKey, (typeof SHIFT_FIELD_SUFFIXES)[number]> = {
  productionOperator: "Production Operator",
  technician: "Technician",
  startTime: "Start Time",
  endTime: "End Time",
  setupTime: "Setup Time (min)",
  lossTime: "Loss Time (min)",
  breakTime: "Break Time (min)",
  shotsCount: "Shots Count",
  okQuantity: "OK Quantity",
  defectQuantity: "Defect Quantity",
  moldingTempStart: "Molding Temp Start (°C)",
  moldingTempEnd: "Molding Temp End (°C)",
  standardMoldingTemp: "Standard Molding Temp (°C)",
};

export const MATERIAL_FIELD_SUFFIXES = [
  "Material Name",
  "Start Lot No.",
  "End Lot No.",
  "Molding Weight (g)",
  "Standard Molding Weight (g)",
] as const;

export type MaterialFieldKey =
  | "materialName"
  | "startLotNo"
  | "endLotNo"
  | "moldingWeight"
  | "standardMoldingWeight";

export const MATERIAL_FIELD_KEYS: MaterialFieldKey[] = [
  "materialName",
  "startLotNo",
  "endLotNo",
  "moldingWeight",
  "standardMoldingWeight",
];

const MATERIAL_KEY_TO_SUFFIX: Record<
  MaterialFieldKey,
  (typeof MATERIAL_FIELD_SUFFIXES)[number]
> = {
  materialName: "Material Name",
  startLotNo: "Start Lot No.",
  endLotNo: "End Lot No.",
  moldingWeight: "Molding Weight (g)",
  standardMoldingWeight: "Standard Molding Weight (g)",
};

export const PMCR_FIELD_LABELS = {
  moNo: "M.O. No.",
  productionDate: "Production Date",
  productionInstruction: "Production Instruction",
  datePrepared: "Date Prepared",
  productionQuantity: "Production Quantity",
  partName: "Part Name",
  partNumber: "Part Number",
  productionPlanner: "Production Planner",
  supervisor: "Supervisor",
  descriptionOfConcessions: "Description of Concessions",
  concessionDetails: "Concession Details",
  firstArticleContent: "First Article Content (when 4M Change)",
  confirmedBy: "Confirmed By (Supervisor)",
  approvedBy: "Approved By (Manager)",
} as const;

export function getShiftFieldLabel(shiftIndex: number, key: ShiftFieldKey): string {
  return `Shift ${shiftIndex} — ${SHIFT_KEY_TO_SUFFIX[key]}`;
}

export function getMaterialFieldLabel(materialIndex: number, key: MaterialFieldKey): string {
  return `Material ${materialIndex} — ${MATERIAL_KEY_TO_SUFFIX[key]}`;
}

export function getFourMFieldLabel(item: (typeof FOURM_ITEMS)[number], shiftIndex: number): string {
  return `4M — ${item} — Shift ${shiftIndex}`;
}

export function getPMCRFillPath(formId: string) {
  return `/forms/${formId}/fill/parts-manufacturing-control-record`;
}
