import { isDlrHourlySourceDay } from "@/lib/assembly/manual-defect-entry";
import { formatLineLabel } from "@/lib/assembly/shared-records";

/** Where an event's quantity goes, as read from the server when the event is opened. */
export type DefectProjectionTarget = "derived" | "legacy" | "no-board";

/** Outcome reported by the server for the write that was just made. */
export type DefectProjectionOutcome =
  | "applied"
  | "unchanged"
  | "legacy"
  | "no-board"
  | "not-projected";

function lineText(lineKey: string | null): string {
  const label = formatLineLabel(lineKey);
  return lineKey !== null && /^\d+$/.test(label) ? `Line ${label}` : label;
}

/** Shown before the cutover day, when today's boards still use manual Defective Qty. */
export function dlrCutoverNotice(
  productionDayKey: string,
  cutoverDayKey: string | null,
): string | null {
  if (!cutoverDayKey || productionDayKey >= cutoverDayKey) return null;
  if (isDlrHourlySourceDay(productionDayKey)) return null;
  return `Defect reports are added to PMB Defective Qty from production day ${cutoverDayKey}. Today's boards keep their manually entered Defective Qty.`;
}

/**
 * Notice for a defect report that is not counted on a PMB. Null when it is
 * counted (or nothing was projected), so the UI never implies inclusion that
 * did not happen.
 */
export function defectProjectionNotice(
  state: DefectProjectionTarget | DefectProjectionOutcome,
  where: { lineKey: string | null; productionDayKey?: string | null },
): string | null {
  const line = lineText(where.lineKey);
  const day = where.productionDayKey ? ` on ${where.productionDayKey}` : "";
  if (state === "no-board") {
    return `There is no Production Management Board for ${line}${day}, so this report is not counted in any PMB Defective Qty yet.`;
  }
  if (state === "legacy") {
    return `The Production Management Board for ${line}${day} was started before defect reports were linked to it and keeps its manual Defective Qty, so this report is not added there.`;
  }
  return null;
}
