export const PLANNED_FIELD_SUFFIXES = [
  "Plan Quantity",
  "Plan RH Qty",
  "Plan LH Qty",
  "Production Plan Quantity",
] as const;

export const ACTUAL_FIELD_SUFFIXES = [
  "Actual Quantity",
  "Actual RH Qty",
  "Actual LH Qty",
  "OK Quantity",
  "Completed Quantity",
] as const;

export const DEFECTIVE_FIELD_SUFFIXES = [
  "Defective Qty",
  "Defect Quantity",
] as const;

export const DATE_FIELD_LABEL = "Date";

export type SubmissionValueRow = {
  value: string | null;
  field: { label: string };
};

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fieldMatchesSuffix(label: string, suffix: string): boolean {
  return label === suffix || label.endsWith(` — ${suffix}`);
}

export function parseQuantityValue(value: string | null | undefined): number {
  if (value == null || value.trim() === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function aggregateQuantitiesFromValues(values: SubmissionValueRow[]) {
  let plannedQty = 0;
  let actualQty = 0;
  let defectiveQty = 0;

  for (const { field, value } of values) {
    const label = field.label;
    if (PLANNED_FIELD_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      plannedQty += parseQuantityValue(value);
    } else if (ACTUAL_FIELD_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      actualQty += parseQuantityValue(value);
    } else if (DEFECTIVE_FIELD_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      defectiveQty += parseQuantityValue(value);
    }
  }

  return { plannedQty, actualQty, defectiveQty };
}

export function getSubmissionDateFromValues(
  values: SubmissionValueRow[],
): string | null {
  const dateVal = values.find((v) => v.field.label === DATE_FIELD_LABEL);
  return dateVal?.value?.trim() || null;
}

export function isSubmissionForToday(
  values: SubmissionValueRow[],
  createdAt: Date,
  todayKey = getLocalDateKey(),
): boolean {
  const formDate = getSubmissionDateFromValues(values);
  if (formDate) {
    return formDate.slice(0, 10) === todayKey;
  }
  return getLocalDateKey(createdAt) === todayKey;
}
