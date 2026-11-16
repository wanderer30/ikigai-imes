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

/** Default defect code/name values for In-Process Parts rows (Defect Loss Report). */
export const IP_PARTS_DEFECT_CODES = [
  "AN-BSH/M5 / 041/7673847500",
  "W8521L/INR LNS2 / 0680640600",
  "W8521M/HSG / 1828245300",
  "CAP-BRTH/034 / 8755920300",
  "W2109M/PLT / 9151781700",
  "O-RING/10.8-4.8/065 / 9853111400",
  "TPS-PN-C/4-14-CF8/579 / 20429400",
  "CDH1289A/P-SAY S-18931B / 1296568000",
  "W8521M/INR LNS1 / 2538074600",
  "AS AND GR/M5-52-CF8/489 / 1873246700",
  "W8521M/CORD CP1 / 3008943500",
  "HOTMELT/M-800-G / 2451882500",
  "W8521M/BKT / 3497333400",
  "W8521M/LNS HL / 3686879100",
  "W8521M/CORD CP2 / 5292570300",
  "NUT CLIP 5MM / 90677-KAN-T002",
  "W8521M/EXT / 6253543100",
  "W8521M/REF S-AY / 6672709200",
  "WS-GRIP/5/017 / 6067069200",
  "W8521M/CORD CP3 / 7495498700",
  "W8521R/INR LNS2 / 8823406500",
  "CDH1326A/LDU M/PKG1 / 7898681600",
  "CDH1326A/LDU M/PKG2 / 6766950900",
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

/** Fields added in DLR v2: server-captured at the Report Defect click. */
export const DLR_V2_FIELD_LABELS = {
  reportedAt: "Reported At",
  pmbSlot: "PMB Slot",
} as const;

/** Marker field present only on the v2+ schema — used by the seed idempotency check. */
export const DLR_V2_MARKER_FIELD = DLR_V2_FIELD_LABELS.reportedAt;

export const DLR_IDEMPOTENCY_PREFIX = "dlr:";

export function dlrIdempotencyKey(reportId: string): string {
  return `${DLR_IDEMPOTENCY_PREFIX}${reportId}`;
}

/** Captured at the click; never changed by create retries, edits or status changes. */
export const DLR_CAPTURED_FIELD_LABELS: readonly string[] = [
  DLR_V2_FIELD_LABELS.reportedAt,
  DLR_V2_FIELD_LABELS.pmbSlot,
  HEADER_FIELD_LABELS.productionDate,
  HEADER_FIELD_LABELS.shift,
  HEADER_FIELD_LABELS.lineNo,
];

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
