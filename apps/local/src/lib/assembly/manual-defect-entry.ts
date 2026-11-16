import { isDerivedBoardDay } from "@/lib/assembly/shared-records";

/**
 * First production day whose hourly PMB Defective Qty comes only from Defect Loss Reports.
 * Earlier days keep the legacy or report-derived behavior they already have.
 * Do not change this after release: a later edit would reclassify those days.
 */
export const DLR_HOURLY_SOURCE_DAY = "2026-10-14";

export const DLR_HOURLY_DEFECT_BANNER =
  "Defective Qty: the sum of Defect Loss Reports for that hour. It is not typed on this board.";

/** True when the production-day key is on or after {@link DLR_HOURLY_SOURCE_DAY}. A missing key is not. */
export function isDlrHourlySourceDay(productionDayKey: string | null | undefined): boolean {
  return typeof productionDayKey === "string" && productionDayKey >= DLR_HOURLY_SOURCE_DAY;
}

/**
 * Defective Qty is calculated from defect reports, and a board save must not write it.
 * From {@link DLR_HOURLY_SOURCE_DAY} this is always true.
 * An earlier day is report-owned only when it is already on or after the DLR publish cutover.
 */
export function reportOwnsDefectCells(
  productionDayKey: string | null | undefined,
  cutoverDayKey: string | null | undefined,
): boolean {
  if (typeof productionDayKey !== "string" || productionDayKey.length === 0) return false;
  if (isDlrHourlySourceDay(productionDayKey)) return true;
  return isDerivedBoardDay(productionDayKey, cutoverDayKey);
}

/**
 * Read-only on a report-owned board, and on every hourly-source day even when a
 * stale derived flag is still false.
 */
export function pmbDefectCellsReadOnly(
  defectsDerived: boolean,
  productionDayKey: string | null | undefined,
): boolean {
  return defectsDerived || isDlrHourlySourceDay(productionDayKey);
}
