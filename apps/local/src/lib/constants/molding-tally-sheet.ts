export const MOLDING_TALLY_SHEET_NAME = "Molding Tally Sheet";

export const MOLDING_FIELD_LABELS = {
  dateShift: "Date & Shift",
  ldNo: "L.D. No.",
  machineNo: "Machine No.",
  modelName: "Model Name",
  partNumber: "Part Number",
  partName: "Part Name",
  startTime: "Start Time",
  endTime: "End Time",
  machineStartCount: "Machine Start Count",
  machineEndCount: "Machine End Count",
  totalGoodParts: "Total Good Parts (PCS)",
  totalNoGoodParts: "Total No Good Parts (PCS)",
  totalPartsProduced: "Total Parts Produced (PCS)",
  totalStartupRejects: "Total Start-Up Rejects (PCS)",
  operatorName: "Operator Name",
  checkedBy: "Checked By (Technician)",
  approvedBy: "Approved By (Plant Manufacturing/Section Manager/Group Head)",
  totalPurge: "Total Purge (kg)",
  additionalRemarks: "Additional Remarks",
} as const;

export const DEFECT_LABELS = [
  "Colorless Dots",
  "Same Color Dots",
  "Burn Marks",
  "Silver Streaks",
  "Scratches",
  "Crack",
  "Dirty Parts",
  "Flow Lines",
  "Short Shots",
  "Burr",
  "Weld",
  "Operator/Self-Damage (Dirt)",
  "Wavy Surface",
  "Bubbles",
  "Thread",
  "Moist/Grease",
  "Parting Line (Crack)",
  "Foreign Material",
  "Lens Gate",
  "Flashing",
  "Black Dots",
  "White Marks",
  "Others 1",
  "Others 2",
  "Others 3",
] as const;

export const DEFAULT_PERIOD_HEADERS = ["Period 1", "Period 2", "Period 3"] as const;

export function getMoldingFillPath(formId: string) {
  return `/forms/${formId}/fill/molding-tally-sheet`;
}
