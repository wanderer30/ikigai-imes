/**
 * Local PCR drafts are only restored on the production day they were started;
 * a draft carried over from an earlier day would otherwise prefill yesterday's
 * entries into today's shared record.
 */
export function isPcrDraftForDay(draft: { productionDate?: unknown }, dayKey: string): boolean {
  const raw = typeof draft.productionDate === "string" ? draft.productionDate.trim() : "";
  return raw.slice(0, 10) === dayKey;
}

/** Shift totals come from the chosen source line's PMB, never from a draft made before choosing it. */
export function withoutShiftTotals<T extends { completedQuantity?: number | ""; defectQuantity?: number | "" }>(
  rows: T[],
): T[] {
  return rows.map((row) => ({ ...row, completedQuantity: "", defectQuantity: "" }));
}
