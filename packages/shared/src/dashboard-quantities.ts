export const PRODUCTION_DAY_START_HOUR = 6;

export const PLANNED_FIELD_SUFFIXES = [
  "Plan Quantity",
  "Plan RH Qty",
  "Plan LH Qty",
  "Production Plan Quantity",
  "Production Quantity",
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

/** Cumulative totals — use max per submission when row quantities are absent. */
export const CUMULATIVE_PLANNED_SUFFIXES = ["Plan Sum"] as const;
export const CUMULATIVE_ACTUAL_SUFFIXES = [
  "Actual Sum",
  "Total Completed Quantity",
] as const;
export const CUMULATIVE_DEFECTIVE_SUFFIXES = ["Total Defect Quantity"] as const;

export const DATE_FIELD_LABELS = [
  "Date",
  "Production Date",
  "Date Prepared",
] as const;

/** @deprecated Use DATE_FIELD_LABELS */
export const DATE_FIELD_LABEL = DATE_FIELD_LABELS[0];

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

/** Production day key — shifts at 6:00 AM (before 6 AM counts as previous day). */
export function getProductionDayKey(date = new Date()): string {
  const adjusted = new Date(date);
  if (adjusted.getHours() < PRODUCTION_DAY_START_HOUR) {
    adjusted.setDate(adjusted.getDate() - 1);
  }
  return getLocalDateKey(adjusted);
}

export function getProductionDayStart(reference = new Date()): Date {
  const key = getProductionDayKey(reference);
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, PRODUCTION_DAY_START_HOUR, 0, 0, 0);
}

export function getProductionDayEnd(reference = new Date()): Date {
  const end = getProductionDayStart(reference);
  end.setDate(end.getDate() + 1);
  end.setMilliseconds(-1);
  return end;
}

export function fieldMatchesSuffix(label: string, suffix: string): boolean {
  return label === suffix || label.endsWith(` — ${suffix}`);
}

export function parseQuantityValue(value: string | null | undefined): number {
  if (value == null || value.trim() === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizeDateKey(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalDateKey(parsed);
  }
  return trimmed.slice(0, 10);
}

export function aggregateQuantitiesFromValues(values: SubmissionValueRow[]) {
  let plannedQty = 0;
  let actualQty = 0;
  let defectiveQty = 0;
  let maxPlanSum = 0;
  let maxActualSum = 0;
  let maxDefectTotal = 0;

  for (const { field, value } of values) {
    const label = field.label;
    const qty = parseQuantityValue(value);

    if (PLANNED_FIELD_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      plannedQty += qty;
    } else if (CUMULATIVE_PLANNED_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      maxPlanSum = Math.max(maxPlanSum, qty);
    } else if (ACTUAL_FIELD_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      actualQty += qty;
    } else if (CUMULATIVE_ACTUAL_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      maxActualSum = Math.max(maxActualSum, qty);
    } else if (DEFECTIVE_FIELD_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      defectiveQty += qty;
    } else if (CUMULATIVE_DEFECTIVE_SUFFIXES.some((s) => fieldMatchesSuffix(label, s))) {
      maxDefectTotal = Math.max(maxDefectTotal, qty);
    }
  }

  return {
    plannedQty: plannedQty > 0 ? plannedQty : maxPlanSum,
    actualQty: actualQty > 0 ? actualQty : maxActualSum,
    defectiveQty: defectiveQty > 0 ? defectiveQty : maxDefectTotal,
  };
}

export function getSubmissionDateFromValues(
  values: SubmissionValueRow[],
): string | null {
  for (const label of DATE_FIELD_LABELS) {
    const dateVal = values.find((v) => v.field.label === label);
    const trimmed = dateVal?.value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export function isSubmissionForProductionDay(
  values: SubmissionValueRow[],
  createdAt: Date,
  productionDayKey = getProductionDayKey(),
): boolean {
  const formDate = getSubmissionDateFromValues(values);
  if (formDate) {
    return normalizeDateKey(formDate) === productionDayKey;
  }

  const start = getProductionDayStart();
  const end = getProductionDayEnd();
  return createdAt >= start && createdAt <= end;
}

/** @deprecated Use isSubmissionForProductionDay */
export function isSubmissionForToday(
  values: SubmissionValueRow[],
  createdAt: Date,
  todayKey = getProductionDayKey(),
): boolean {
  return isSubmissionForProductionDay(values, createdAt, todayKey);
}
