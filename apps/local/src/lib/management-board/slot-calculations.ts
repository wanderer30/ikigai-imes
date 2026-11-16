/**
 * Shared Management Board shift-slot quantity calculations.
 * Used by the fill UI and by the Raspberry Pi production-count service
 * so Difference / running sums stay consistent.
 */

import { readLiveQuantity } from "@/lib/quantities/whole-quantity";

export type SlotQtyValue = number | string | "";

export type SlotCalcRow = {
  planQty?: SlotQtyValue;
  actualQty?: SlotQtyValue;
  planSum?: SlotQtyValue;
  actualSum?: SlotQtyValue;
  difference?: SlotQtyValue;
  differenceSum?: SlotQtyValue;
  defectiveQty?: SlotQtyValue;
  reason?: string;
  hotMelt?: string;
};

export type SlotCalcResult = {
  planSum: number | "";
  actualSum: number | "";
  difference: number | "";
  differenceSum: number | "";
};

export function toSlotNumber(value: SlotQtyValue | null | undefined): number {
  if (value === "" || value === undefined || value === null) return 0;
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
}

export function hasSlotNumberInput(
  value: SlotQtyValue | null | undefined,
): boolean {
  return value !== "" && value !== undefined && value !== null;
}

/**
 * Recalculate Plan Sum, Actual Sum, Difference, and Difference Sum for a
 * contiguous slot sequence. Running totals start at zero for the first row.
 *
 * Mirrors the Management Board UI rules:
 * - difference = actualQty - planQty when plan or actual has input
 * - running sums only advance when the corresponding qty has input
 *
 * For a full production day, pass Shift 1 rows then Shift 2 rows so Plan Sum /
 * Actual Sum continue across the shift boundary. Do not concatenate slots from
 * different production days.
 */
export function calcShiftSlotsClean<T extends SlotCalcRow>(
  rows: T[],
): Array<T & SlotCalcResult> {
  let runningPlan = 0;
  let runningActual = 0;

  return rows.map((row) => {
    const planQty = toSlotNumber(row.planQty);
    const actualQty = toSlotNumber(row.actualQty);
    const hasPlan = hasSlotNumberInput(row.planQty);
    const hasActual = hasSlotNumberInput(row.actualQty);

    if (hasPlan) runningPlan += planQty;
    if (hasActual) runningActual += actualQty;

    const hasDiffInput = hasPlan || hasActual;

    return {
      ...row,
      planSum: (hasPlan ? runningPlan : "") as number | "",
      actualSum: (hasActual ? runningActual : "") as number | "",
      difference: (hasDiffInput ? actualQty - planQty : "") as number | "",
      differenceSum: (hasDiffInput
        ? runningActual - runningPlan
        : "") as number | "",
    };
  });
}

/** Shift 1 then Shift 2 with one running Plan Sum / Actual Sum for the day. */
export function calcProductionDaySlotsClean<T extends SlotCalcRow>(
  shift1: T[],
  shift2: T[],
): { shift1: Array<T & SlotCalcResult>; shift2: Array<T & SlotCalcResult> } {
  const all = calcShiftSlotsClean([...shift1, ...shift2]);
  return {
    shift1: all.slice(0, shift1.length),
    shift2: all.slice(shift1.length),
  };
}

function isInvalidQty(value: SlotQtyValue | null | undefined): boolean {
  return readLiveQuantity(value) === null;
}

/**
 * Fill-UI version of `calcShiftSlotsClean` for unsaved input: an invalid Plan Qty
 * blanks that slot's Difference and the Plan Sum / Difference Sum from that slot
 * on, instead of calculating with it. Actual Sum does not depend on Plan Qty.
 * Pass Shift 1 then Shift 2 for production-day continuity (same as clean calc).
 */
export function calcShiftSlotsForDisplay<T extends SlotCalcRow>(
  rows: T[],
): Array<T & SlotCalcResult> {
  const calculated = calcShiftSlotsClean(
    rows.map((row) => (isInvalidQty(row.planQty) ? { ...row, planQty: "" } : row)),
  );
  let planBroken = false;
  return calculated.map((row, index) => {
    const invalidPlan = isInvalidQty(rows[index]!.planQty);
    if (invalidPlan) planBroken = true;
    return {
      ...row,
      planQty: rows[index]!.planQty,
      planSum: planBroken ? "" : row.planSum,
      difference: invalidPlan ? "" : row.difference,
      differenceSum: planBroken ? "" : row.differenceSum,
    } as T & SlotCalcResult;
  });
}

/** Display calc for Shift 1 then Shift 2 with one running Plan Sum / Actual Sum. */
export function calcProductionDaySlotsForDisplay<T extends SlotCalcRow>(
  shift1: T[],
  shift2: T[],
): { shift1: Array<T & SlotCalcResult>; shift2: Array<T & SlotCalcResult> } {
  const all = calcShiftSlotsForDisplay([...shift1, ...shift2]);
  return {
    shift1: all.slice(0, shift1.length),
    shift2: all.slice(shift1.length),
  };
}

export type GrandTotals = {
  totalPlanQty: number | "";
  totalPlanSum: number | "";
  totalActualQty: number;
  totalActualSum: number;
  totalDifference: number | "";
  totalDifferenceSum: number | "";
  totalDefectiveQty: number | "";
};

/** An invalid Plan or Defective Qty blanks the totals calculated from it. */
export function sumGrandTotals(
  shift1: SlotCalcRow[],
  shift2: SlotCalcRow[],
): GrandTotals {
  const all = [...shift1, ...shift2];
  const planInvalid = all.some((row) => isInvalidQty(row.planQty));
  const defectiveInvalid = all.some((row) => isInvalidQty(row.defectiveQty));
  const totalPlanQty = all.reduce((sum, row) => sum + toSlotNumber(row.planQty), 0);
  const totalActualQty = all.reduce(
    (sum, row) => sum + toSlotNumber(row.actualQty),
    0,
  );
  const totalDefectiveQty = all.reduce(
    (sum, row) => sum + toSlotNumber(row.defectiveQty),
    0,
  );
  const totalDifference = totalActualQty - totalPlanQty;

  return {
    totalPlanQty: planInvalid ? "" : totalPlanQty,
    totalPlanSum: planInvalid ? "" : totalPlanQty,
    totalActualQty,
    totalActualSum: totalActualQty,
    totalDifference: planInvalid ? "" : totalDifference,
    totalDifferenceSum: planInvalid ? "" : totalDifference,
    totalDefectiveQty: defectiveInvalid ? "" : totalDefectiveQty,
  };
}
