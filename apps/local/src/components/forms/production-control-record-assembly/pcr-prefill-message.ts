import type { AvailableLine } from "@/lib/assembly/shared-records";
import type { PcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";

/** `info` = totals were prefilled from the line's PMB; `warn` explains why they were left blank. */
export function prefillBannerMessage(
  linePrefill: Pick<PcrLinePrefill, "prefill" | "source">,
  line: AvailableLine | undefined,
): { kind: "warn" | "info"; text: string } {
  const { source, prefill } = linePrefill;
  const label = describeLine(source.lineKey);
  if (!prefill || !source.boardId) {
    return {
      kind: "warn",
      text: line?.sources.includes("device")
        ? `${label} has a production counter but no PMB yet, so shift totals were left blank.`
        : `No PMB for ${label} yet, so shift totals were left blank.`,
    };
  }
  const hasValues =
    prefill.shift1Completed > 0 ||
    prefill.shift1Defect > 0 ||
    prefill.shift2Completed > 0 ||
    prefill.shift2Defect > 0;
  if (!hasValues) {
    return {
      kind: "warn",
      text: `The PMB for ${label} has no production or defect counts yet, so shift totals were left blank.`,
    };
  }
  return { kind: "info", text: `Shift totals prefilled from PMB · ${label}` };
}
