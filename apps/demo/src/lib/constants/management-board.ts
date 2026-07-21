export const MANAGEMENT_BOARD_FORM_NAME = "Parts Manufacturing Management Board";

export const MANAGEMENT_BOARD_FILL_PATH = (formId: string) =>
  `/forms/${formId}/fill/management-board`;

export const HOUR_SLOTS = [
  "18:00-19:00",
  "19:00-20:00",
  "20:00-21:00",
  "21:00-22:00",
  "22:00-23:00",
  "23:00-24:00",
  "24:00-1:00",
  "1:00-2:00",
  "2:00-3:00",
  "3:00-4:00",
  "4:00-5:00",
  "5:00-6:00",
] as const;

export const SLOT_FIELDS = [
  "Part Name",
  "Part Number",
  "Plan RH Qty",
  "Plan LH Qty",
  "Plan Sum",
  "Actual RH Qty",
  "Actual LH Qty",
  "Actual Sum",
  "Difference RH",
  "Difference LH",
  "Difference Sum",
  "Reason for Delay/Advance",
  "Checked By",
] as const;

export type SlotFieldKey = (typeof SLOT_FIELDS)[number];

export const HEADER_FIELD_LABELS = {
  date: "Date",
  machineLine: "Machine No. / Line No.",
  process: "Process",
  cycleTime: "Cycle Time",
  workerName: "Worker Name",
  partName: "Part Name",
  targetEfficiency: "Target Efficiency",
  technician: "Technician",
  partNo: "Part No.",
  targetDefect: "Target Defect",
  materialLot: "Material Name / Lot No.",
  standardMoldingWeight: "Standard Molding Weight",
  startCount: "Start Count",
  endCount: "End Count",
  approvedBy: "Approved By (Manager)",
} as const;

const NUMBER_SLOT_FIELDS = new Set<SlotFieldKey>([
  "Plan RH Qty",
  "Plan LH Qty",
  "Plan Sum",
  "Actual RH Qty",
  "Actual LH Qty",
  "Actual Sum",
  "Difference RH",
  "Difference LH",
  "Difference Sum",
]);

const AUTO_CALC_SLOT_FIELDS = new Set<SlotFieldKey>([
  "Plan Sum",
  "Actual Sum",
  "Difference RH",
  "Difference LH",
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

export const CALCULATED_SLOT_FIELDS = SLOT_FIELDS.filter((f) =>
  isAutoCalcSlotField(f),
) as SlotFieldKey[];
