/**
 * Shared Management Board shift-slot quantity calculations.
 * Used by the fill UI and by the Raspberry Pi production-count service
 * so Difference / running sums stay consistent.
 */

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
 * Recalculate Plan Sum, Actual Sum, Difference, and Difference Sum for a shift.
 * Mirrors the original Management Board UI rules:
 * - difference = actualQty - planQty when plan or actual has input
 * - running sums only advance when the corresponding qty has input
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

export type GrandTotals = {
  totalPlanQty: number;
  totalPlanSum: number;
  totalActualQty: number;
  totalActualSum: number;
  totalDifference: number;
  totalDifferenceSum: number;
  totalDefectiveQty: number;
};

export function sumGrandTotals(
  shift1: SlotCalcRow[],
  shift2: SlotCalcRow[],
): GrandTotals {
  const all = [...shift1, ...shift2];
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
    totalPlanQty,
    totalPlanSum: totalPlanQty,
    totalActualQty,
    totalActualSum: totalActualQty,
    totalDifference,
    totalDifferenceSum: totalDifference,
    totalDefectiveQty,
  };
}
