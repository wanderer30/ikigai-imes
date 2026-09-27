import {
  getProductionDayKey,
  isSubmissionForProductionDay,
  parseQuantityValue,
} from "@mes/shared";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";

export type ProductionOutputPoint = {
  slotLabel: string;
  planQty: number;
  actualQty: number;
};

export type ChartBoardRow = {
  productionDayKey?: string | null;
  lifecycleStatus?: string | null;
  createdAt: Date;
  values: Array<{ value: string | null; field: { label: string } }>;
};

/** Slot order matches the Management Board: shift 1 then shift 2. */
export function productionOutputSlots(): string[] {
  return [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS];
}

export function emptyProductionOutputSeries(): ProductionOutputPoint[] {
  return productionOutputSlots().map((slotLabel) => ({
    slotLabel,
    planQty: 0,
    actualQty: 0,
  }));
}

export function addBoardValuesToSeries(
  series: ProductionOutputPoint[],
  values: ChartBoardRow["values"],
): void {
  const byLabel = new Map<string, string | null>();
  for (const row of values) {
    byLabel.set(row.field.label, row.value);
  }

  for (const point of series) {
    const planLabel = getSlotFieldLabel(point.slotLabel, "Plan Quantity");
    const actualLabel = getSlotFieldLabel(point.slotLabel, "Actual Quantity");
    point.planQty += parseQuantityValue(byLabel.get(planLabel));
    point.actualQty += parseQuantityValue(byLabel.get(actualLabel));
  }
}

/**
 * Same ACTIVE + production-day rules as dashboard counter Actual Qty
 * (`getOwnerActiveBoardActualQty`).
 */
export function isActiveBoardForProductionDay(
  board: ChartBoardRow,
  productionDayKey: string,
): boolean {
  if (board.lifecycleStatus && board.lifecycleStatus !== "ACTIVE") {
    return false;
  }
  if (board.productionDayKey) {
    return board.productionDayKey === productionDayKey;
  }
  return isSubmissionForProductionDay(
    board.values,
    board.createdAt,
    productionDayKey,
  );
}

export function buildProductionOutputSeries(
  boards: ChartBoardRow[],
  productionDayKey: string = getProductionDayKey(),
): ProductionOutputPoint[] {
  const series = emptyProductionOutputSeries();
  for (const board of boards) {
    if (!isActiveBoardForProductionDay(board, productionDayKey)) continue;
    addBoardValuesToSeries(series, board.values);
  }
  return series;
}
