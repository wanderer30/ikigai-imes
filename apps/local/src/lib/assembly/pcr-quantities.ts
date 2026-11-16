import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  DEFECT_CATEGORIES,
  PARTS_COUNT,
  PCR_ASSEMBLY_FIELD_LABELS,
  SHIFT_INDICES,
  getDefectCategoryFieldLabel,
  getPartFieldLabel,
  getProcessFieldLabel,
  type ProcessFieldKey,
} from "@/lib/constants/production-control-record-assembly";
import {
  readStoredQuantity,
  requireWholeQuantityText,
  wholeQuantityLabelMessage,
} from "@/lib/quantities/whole-quantity";

/** Shift 1 and Shift 2 production are stored under the first two processes. */
const SHIFT_PROCESSES = [ASSEMBLY_PROCESSES[0], ASSEMBLY_PROCESSES[1]] as const;

const PROCESS_COUNT_KEYS: readonly ProcessFieldKey[] = [
  "numberOfWorkers",
  "completedQuantity",
  "defectQuantity",
  "totalCompletedQuantity",
  "totalDefectQuantity",
];

/** Physical counts on the PCR. Break Time (minutes) is a time value and is not listed. */
const PCR_COUNT_LABELS: ReadonlySet<string> = new Set([
  PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity,
  ...ASSEMBLY_PROCESSES.flatMap((process) =>
    PROCESS_COUNT_KEYS.map((key) => getProcessFieldLabel(process, key)),
  ),
  ...DEFECT_CATEGORIES.flatMap((category) =>
    SHIFT_INDICES.map((shift) => getDefectCategoryFieldLabel(category, shift)),
  ),
  ...Array.from({ length: PARTS_COUNT }, (_, i) => [
    getPartFieldLabel(i + 1, "quantity"),
    getPartFieldLabel(i + 1, "lossQuantity"),
  ]).flat(),
  DAY_SUMMARY_FIELD_LABELS.totalCompleted,
  DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
]);

/** Totals derived from the shift Completed/Defect Quantity; never taken from a client. */
const PCR_DERIVED_TOTAL_LABELS: ReadonlySet<string> = new Set([
  ...SHIFT_PROCESSES.flatMap((process) => [
    getProcessFieldLabel(process, "totalCompletedQuantity"),
    getProcessFieldLabel(process, "totalDefectQuantity"),
  ]),
  DAY_SUMMARY_FIELD_LABELS.totalCompleted,
  DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
]);

export function isPcrCountLabel(label: string): boolean {
  return PCR_COUNT_LABELS.has(label);
}

export function isPcrDerivedTotalLabel(label: string): boolean {
  return PCR_DERIVED_TOTAL_LABELS.has(label);
}

/**
 * Per-process totals copy each shift's quantity (blank stays blank); the day
 * totals are the sum of both shifts (always written, 0 included).
 */
export function recalculatePcrTotals(byLabel: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  let dayCompleted = 0;
  let dayDefect = 0;
  for (const process of SHIFT_PROCESSES) {
    const completed = byLabel[getProcessFieldLabel(process, "completedQuantity")] ?? "";
    const defect = byLabel[getProcessFieldLabel(process, "defectQuantity")] ?? "";
    out[getProcessFieldLabel(process, "totalCompletedQuantity")] =
      completed.trim() === "" ? "" : String(readStoredQuantity(completed));
    out[getProcessFieldLabel(process, "totalDefectQuantity")] =
      defect.trim() === "" ? "" : String(readStoredQuantity(defect));
    dayCompleted += readStoredQuantity(completed);
    dayDefect += readStoredQuantity(defect);
  }
  out[DAY_SUMMARY_FIELD_LABELS.totalCompleted] = String(dayCompleted);
  out[DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity] = String(dayDefect);
  return out;
}

/**
 * Values to write for a PCR create or update: submitted counts are validated and
 * normalized ("007" → "7"; decimals, signs, "1e3" and hex are rejected), client
 * totals are dropped, and every total is recalculated from the stored values
 * merged with the submitted ones. Other values pass through unchanged.
 */
export function preparePcrValues(input: {
  fields: Array<{ id: string; label: string }>;
  submitted: Array<{ fieldId: string; value: string }>;
  stored?: Map<string, string>;
}): Array<{ fieldId: string; value: string }> {
  const labelById = new Map(input.fields.map((f) => [f.id, f.label]));
  const idByLabel = new Map(input.fields.map((f) => [f.label, f.id]));

  const writes = new Map<string, string>();
  for (const { fieldId, value } of input.submitted) {
    const label = labelById.get(fieldId);
    if (label === undefined || isPcrDerivedTotalLabel(label)) continue;
    writes.set(
      fieldId,
      isPcrCountLabel(label) ? requireWholeQuantityText(value, wholeQuantityLabelMessage(label)) : value,
    );
  }

  const merged: Record<string, string> = {};
  for (const [fieldId, value] of input.stored ?? []) {
    const label = labelById.get(fieldId);
    if (label !== undefined) merged[label] = value;
  }
  for (const [fieldId, value] of writes) merged[labelById.get(fieldId)!] = value;

  for (const [label, value] of Object.entries(recalculatePcrTotals(merged))) {
    const id = idByLabel.get(label);
    if (id) writes.set(id, value);
  }
  return [...writes].map(([fieldId, value]) => ({ fieldId, value }));
}
