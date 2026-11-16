import {
  getProductionWallClock,
  manilaWallTimeToUtcDate,
  PRODUCTION_DAY_START_HOUR,
} from "@mes/shared";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";

export type PcrProductionSummary = {
  /** Day total of good (accepted) output for the selected line. */
  totalCompletedQuantity: number;
  totalDefectQuantity: number;
};

/**
 * Good / accepted output for one shift: PMB Actual Sum minus Defective Qty.
 * Never negative; blanks/zeros stay 0 (callers map 0 → empty inputs).
 */
export function pcrGoodQuantity(actualSum: number, defectQty: number): number {
  return Math.max(0, actualSum - defectQty);
}

/** Per-shift good quantities from one line's PMB prefill (Actual − Defective). */
export function pcrShiftGoodQuantities(prefill: PCRAssemblyShiftPrefill): {
  shift1Good: number;
  shift2Good: number;
} {
  return {
    shift1Good: pcrGoodQuantity(prefill.shift1Completed, prefill.shift1Defect),
    shift2Good: pcrGoodQuantity(prefill.shift2Completed, prefill.shift2Defect),
  };
}

/**
 * Day-level summary from authoritative PMB shift totals for one line.
 * Total Good = (S1 Actual − S1 Defective) + (S2 Actual − S2 Defective).
 * Total Defect = S1 Defective + S2 Defective.
 */
export function pcrProductionSummaryFromPrefill(
  prefill: PCRAssemblyShiftPrefill | null | undefined,
): PcrProductionSummary | null {
  if (!prefill) return null;
  const { shift1Good, shift2Good } = pcrShiftGoodQuantities(prefill);
  return {
    totalCompletedQuantity: shift1Good + shift2Good,
    totalDefectQuantity: prefill.shift1Defect + prefill.shift2Defect,
  };
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** `16/10/2026 06:00 AM` from Manila wall-clock parts (not the browser locale). */
export function formatProductionDayBoundaryLabel(parts: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}): string {
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const meridiem = parts.hour >= 12 ? "PM" : "AM";
  return `${pad2(parts.day)}/${pad2(parts.month)}/${parts.year} ${pad2(hour12)}:${pad2(parts.minute)} ${meridiem}`;
}

/**
 * Production-day window for a selected YYYY-MM-DD key: 06:00 Asia/Manila that
 * calendar morning through 06:00 the following calendar morning.
 */
export function productionDayBoundaryLabels(dayKey: string): {
  start: string;
  end: string;
} | null {
  const key = dayKey.trim().slice(0, 10);
  if (!DAY_KEY_RE.test(key)) return null;
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return null;
  const startUtc = manilaWallTimeToUtcDate(y, m, d, PRODUCTION_DAY_START_HOUR, 0, 0, 0);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return {
    start: formatProductionDayBoundaryLabel(getProductionWallClock(startUtc)),
    end: formatProductionDayBoundaryLabel(getProductionWallClock(endUtc)),
  };
}
