export const PRODUCTION_DAY_START_HOUR = 6;

/**
 * Fixed plant timezone for production-day and slot wall-clock math.
 * Asia/Manila is permanently UTC+8 (no DST).
 */
export const PRODUCTION_TIMEZONE = "Asia/Manila";

/** Manila is UTC+8 with no daylight saving. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export type ProductionWallClock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

/**
 * Calendar + clock parts of an instant in Asia/Manila.
 * Independent of the MES host OS timezone.
 */
export function getProductionWallClock(date: Date): ProductionWallClock {
  // Shift instant into Manila "UTC face" then read UTC getters.
  const manilaAsUtc = new Date(date.getTime() + MANILA_OFFSET_MS);
  return {
    year: manilaAsUtc.getUTCFullYear(),
    month: manilaAsUtc.getUTCMonth() + 1,
    day: manilaAsUtc.getUTCDate(),
    hour: manilaAsUtc.getUTCHours(),
    minute: manilaAsUtc.getUTCMinutes(),
    second: manilaAsUtc.getUTCSeconds(),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function manilaDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Instant for Asia/Manila wall-clock (stored as UTC DateTime). */
export function manilaWallTimeToUtcDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  return new Date(
    Date.UTC(year, month - 1, day, hour, minute, second, ms) - MANILA_OFFSET_MS,
  );
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const mid = manilaWallTimeToUtcDate(year, month, day, 12, 0, 0, 0);
  mid.setUTCDate(mid.getUTCDate() + deltaDays);
  const parts = getProductionWallClock(mid);
  return { year: parts.year, month: parts.month, day: parts.day };
}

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

/** Server-local calendar date (YYYY-MM-DD). Not used for production-day math. */
export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Production day key in Asia/Manila.
 * Boundary is 06:00 Asia/Manila — before 06:00 belongs to the previous day.
 * Independent of the MES host OS timezone.
 */
export function getProductionDayKey(date = new Date()): string {
  const wall = getProductionWallClock(date);
  if (wall.hour < PRODUCTION_DAY_START_HOUR) {
    const prev = addCalendarDays(wall.year, wall.month, wall.day, -1);
    return manilaDateKey(prev.year, prev.month, prev.day);
  }
  return manilaDateKey(wall.year, wall.month, wall.day);
}

/** Start of the production day (06:00 Asia/Manila) as a UTC Date. */
export function getProductionDayStart(reference = new Date()): Date {
  const key = getProductionDayKey(reference);
  const [y, m, d] = key.split("-").map(Number);
  return manilaWallTimeToUtcDate(
    y!,
    m!,
    d!,
    PRODUCTION_DAY_START_HOUR,
    0,
    0,
    0,
  );
}

/** End of the production day (05:59:59.999 next calendar morning Asia/Manila). */
export function getProductionDayEnd(reference = new Date()): Date {
  const start = getProductionDayStart(reference);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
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

  const [y, m, d] = productionDayKey.split("-").map(Number);
  if (!y || !m || !d) return false;
  const start = manilaWallTimeToUtcDate(
    y,
    m,
    d,
    PRODUCTION_DAY_START_HOUR,
    0,
    0,
    0,
  );
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  return createdAt >= start && createdAt <= end;
}
