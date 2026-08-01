export const DEFECT_LOSS_REPORT_FORM_NAME = "Production Daily Defect Loss Report";

export const DEFECT_LOSS_REPORT_FILL_PATH = (formId: string) =>
  `/forms/${formId}/fill/defect-loss-report`;

export const FG_ROWS = 15;
export const IP_ROWS = 23;

export const DEFECT_CODES = [
  "FM - Foreign Material",
  "CK - Crack/Dents",
  "SS - Short Shot",
  "BB - Bubbles",
  "SV - Silver Streak",
  "IP - Incomplete Parts",
  "OG - Overflowing Glue",
  "DM - Damage/Broken",
  "IG - Insufficient Glue",
  "MA - Misassembly",
  "HL - Hairline",
  "SC - Scratch",
  "FL - Flow Mark",
  "BD - Black Dot",
  "WM - White Mark",
  "OTH - Other",
] as const;

export const SHIFT_OPTIONS = [
  { value: "Morning Shift (1st)", label: "Morning Shift (1st)" },
  { value: "Night Shift (2nd)", label: "Night Shift (2nd)" },
] as const;

export const HEADER_FIELD_LABELS = {
  controlNo: "Control No.",
  datePrepared: "Date Prepared",
  partName: "Part Name",
  model: "Model",
  partNumber: "Part Number",
  lineNo: "Line No.",
  productionDate: "Production Date",
  shift: "Shift",
  fgOverallTotal: "FG Overall Total",
  ipOverallTotal: "IP Overall Total",
  preparedBy: "Prepared By",
  preparedByDate: "Prepared By Date",
  checkedBy: "Checked By",
  checkedByDate: "Checked By Date",
  reportReceivedBy: "Report Received By",
  reportReceivedByDate: "Report Received By Date",
} as const;

const FG_ROW_SUFFIXES = {
  defectCodeName: "Defect Code/Name",
  processName: "Process Name",
  operatorInspector: "Operator/Inspector In-charge",
  defectQty: "Defect Quantity",
  total: "Total",
} as const;

const IP_ROW_SUFFIXES = {
  defectCodeName: "Defect Code/Name",
  processName: "Process Name",
  operatorInspector: "Operator/Inspector In-charge",
  defectQty: "Defect Quantity",
  total: "Total",
} as const;

export type FgRowFieldKey = keyof typeof FG_ROW_SUFFIXES;
export type IpRowFieldKey = keyof typeof IP_ROW_SUFFIXES;

export function fgFieldLabel(row: number, field: FgRowFieldKey): string {
  return `FG ${row} ${FG_ROW_SUFFIXES[field]}`;
}

export function ipFieldLabel(row: number, field: IpRowFieldKey): string {
  return `IP ${row} ${IP_ROW_SUFFIXES[field]}`;
}

/** Management Board → Defect Loss Report prefill mapping (source label → target label). */
export const MANAGEMENT_BOARD_PREFILL_MAP: Record<string, string> = {
  "Part Name": HEADER_FIELD_LABELS.partName,
  "Part No.": HEADER_FIELD_LABELS.partNumber,
  "Line No.": HEADER_FIELD_LABELS.lineNo,
  Date: HEADER_FIELD_LABELS.productionDate,
  Model: HEADER_FIELD_LABELS.model,
  "Contract No.": HEADER_FIELD_LABELS.controlNo,
  "Control No.": HEADER_FIELD_LABELS.controlNo,
};
