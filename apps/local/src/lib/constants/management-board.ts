export const MANAGEMENT_BOARD_FORM_NAME = "Production Management Board";

export const MANAGEMENT_BOARD_FILL_PATH = (formId: string) =>
  `/forms/${formId}/fill/management-board`;

export const SHIFT_1_SLOTS = [
  "6:15-7:00",
  "7:00-8:00",
  "8:15-9:00",
  "9:00-10:00",
  "10:00-10:30",
  "11:30-12:00",
  "12:00-13:00",
  "13:15-14:00",
  "14:00-15:00",
  "15:10-16:00",
  "16:00-17:00",
  "17:00-18:00",
] as const;

export const SHIFT_2_SLOTS = [
  "18:00-19:00",
  "19:00-20:00",
  "20:15-21:00",
  "21:00-22:00",
  "22:00-22:30",
  "23:30-00:00",
  "00:00-1:00",
  "1:15-2:00",
  "2:00-3:00",
  "3:10-4:00",
  "4:00-5:00",
  "5:00-6:00",
] as const;

export const SLOT_FIELDS = [
  "Plan Quantity",
  "Plan Sum",
  "Actual Quantity",
  "Actual Sum",
  "Difference",
  "Difference Sum",
  "Defective Qty",
  "Reason for Delay/Advance",
  "Hot Melt Check/Refill",
] as const;

export type SlotFieldKey = (typeof SLOT_FIELDS)[number];

export const HEADER_FIELD_LABELS = {
  date: "Date",
  lineNo: "Line No.",
  cycleTime: "Cycle Time (sec/pc)",
  process: "Process",
  partName: "Part Name",
  targetEfficiency: "Target Efficiency (%)",
  workerName1st: "Worker Name 1st Shift",
  workerName2nd: "Worker Name 2nd Shift",
  partNo: "Part No.",
  targetDefect: "Target Defect (%)",
  technician: "Technician",
  model: "Model",
  contractNo: "Contract No.",
  endShiftNotes: "End Shift Notes",
  approvedBy: "Approved By (Manager)",
} as const;

const NUMBER_SLOT_FIELDS = new Set<SlotFieldKey>([
  "Plan Quantity",
  "Plan Sum",
  "Actual Quantity",
  "Actual Sum",
  "Difference",
  "Difference Sum",
  "Defective Qty",
]);

const AUTO_CALC_SLOT_FIELDS = new Set<SlotFieldKey>([
  "Plan Sum",
  "Actual Sum",
  "Difference",
  "Difference Sum",
]);

export function getSlotFieldLabel(slot: string, field: SlotFieldKey): string {
  return `${slot} — ${field}`;
}

export function isNumberSlotField(field: SlotFieldKey): boolean {
  return NUMBER_SLOT_FIELDS.has(field);
}

export function isAutoCalcSlotField(field: SlotFieldKey): boolean {
  return AUTO_CALC_SLOT_FIELDS.has(field);
}

export const EDITABLE_SLOT_FIELDS = SLOT_FIELDS.filter(
  (f) => !isAutoCalcSlotField(f),
) as SlotFieldKey[];

export const HOT_MELT_OPTIONS = ["Yes", "No", "N/A"] as const;

/** Marker field present only on v2+ schema — used by seed idempotency check. */
export const V2_MARKER_FIELD = HEADER_FIELD_LABELS.workerName1st;
