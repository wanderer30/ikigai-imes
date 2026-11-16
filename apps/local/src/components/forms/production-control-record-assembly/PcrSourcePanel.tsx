"use client";

import { useCallback, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { toast } from "sonner";
import { getPcrLinePrefillAction } from "@/lib/actions/assembly-companion.actions";
import type { AvailableLine } from "@/lib/assembly/shared-records";
import type { PcrSourceInfo } from "@/lib/types/dedicated-form-edit";
import type {
  PCRAssemblyShiftPrefill,
  PcrLinePrefill,
} from "@/lib/services/pcr-assembly-prefill.service";
import {
  LineSelect,
  describeLine,
  type LineSelection,
} from "@/components/forms/assembly-record/LineSelect";

export const infoBannerClass =
  "no-print mx-3 mb-2 flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200";
export const warnBannerClass =
  "no-print mx-3 mb-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100";

const REFERENCE_NOTICE =
  "Saved values are unchanged. Edit the fields manually if you want to use these totals.";

function ReferenceTotals({ prefill }: { prefill: PCRAssemblyShiftPrefill | null }) {
  const cell = (value: number | undefined) => (value && value > 0 ? value : "—");
  const cellClass = "border border-gray-300 px-2 py-1 dark:border-gray-600";
  return (
    <table className="mt-1 border-collapse text-xs">
      <thead>
        <tr>
          <th className={cellClass}>Shift</th>
          <th className={cellClass}>Completed</th>
          <th className={cellClass}>Defect</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className={cellClass}>1st</td>
          <td className={`${cellClass} text-right tabular-nums`}>{cell(prefill?.shift1Completed)}</td>
          <td className={`${cellClass} text-right tabular-nums`}>{cell(prefill?.shift1Defect)}</td>
        </tr>
        <tr>
          <td className={cellClass}>2nd</td>
          <td className={`${cellClass} text-right tabular-nums`}>{cell(prefill?.shift2Completed)}</td>
          <td className={`${cellClass} text-right tabular-nums`}>{cell(prefill?.shift2Defect)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** Reference choices for an existing PCR: today's lines plus the saved source line. */
export function referenceLineOptions(
  availableLines: AvailableLine[],
  storedLine: string | null | undefined,
): AvailableLine[] {
  if (storedLine === undefined || availableLines.some((line) => line.lineKey === storedLine)) {
    return availableLines;
  }
  return [...availableLines, { lineKey: storedLine, hasBoard: false, sources: [] }];
}

export function referenceTotalsView(prefill: PcrLinePrefill | null, loadError: boolean) {
  if (prefill) return "ready" as const;
  return loadError ? ("error" as const) : ("loading" as const);
}

const REFERENCE_LOAD_FAILED = "Unable to load PMB totals for that line.";

/**
 * Existing PCR: shows the stored source line. In Edit, another line's PMB totals can be
 * shown as a read-only reference; saved values are never refilled.
 */
export function PcrSourcePanel({
  source,
  mode,
  conflictNotice = false,
}: {
  source: PcrSourceInfo;
  mode: "view" | "edit";
  conflictNotice?: boolean;
}) {
  const storedLine = source.sourceLineKey;
  const [referenceLine, setReferenceLine] = useState<LineSelection>(undefined);
  const [referencePrefill, setReferencePrefill] = useState<PcrLinePrefill | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const handleReferenceLineChange = useCallback(
    async (lineKey: string) => {
      setReferenceLine(lineKey);
      setReferencePrefill(null);
      setLoadError(false);
      setLoading(true);
      try {
        const result = await getPcrLinePrefillAction(lineKey, source.productionDayKey);
        if (!result.success) {
          toast.error(result.error ?? REFERENCE_LOAD_FAILED);
          setLoadError(true);
          return;
        }
        setReferencePrefill(result.data);
      } catch {
        toast.error(REFERENCE_LOAD_FAILED);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    },
    [source.productionDayKey],
  );

  const showReference =
    mode === "edit" && referenceLine !== undefined && referenceLine !== storedLine;
  const referenceLines = referenceLineOptions(source.availableLines, storedLine);
  const totalsView = referenceTotalsView(referencePrefill, loadError);

  return (
    <>
      {conflictNotice ? (
        <div className={warnBannerClass}>
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Another user created today&apos;s Production Control Record first, so your entry
            wasn&apos;t saved. The existing record is shown below.
          </span>
        </div>
      ) : null}
      <div className={infoBannerClass}>
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          {storedLine === undefined
            ? "Source line: not recorded"
            : `Source line: ${describeLine(storedLine)}`}
        </span>
      </div>
      {mode === "edit" && referenceLines.length > 0 ? (
        <div className="no-print mx-3 mb-2 rounded-md border border-gray-200 p-2 text-xs dark:border-gray-700">
          <LineSelect
            lines={referenceLines}
            value={
              referenceLine ??
              (typeof storedLine === "string" ? storedLine : undefined)
            }
            onChange={(lineKey) => void handleReferenceLineChange(lineKey)}
            label="Reference line"
            placeholder="Compare with a line…"
            disabled={loading}
            optionLabel={(line) =>
              line.lineKey === storedLine
                ? `${describeLine(line.lineKey)} (saved source)`
                : describeLine(line.lineKey)
            }
          />
          {showReference ? (
            <div className="mt-2">
              <p className="font-medium">
                PMB totals for {describeLine(referenceLine)} (reference only)
              </p>
              {totalsView === "ready" && referencePrefill ? (
                <ReferenceTotals prefill={referencePrefill.prefill} />
              ) : totalsView === "error" ? (
                <p className="text-red-700 dark:text-red-400">
                  PMB totals for this line couldn&apos;t be loaded.{" "}
                  <button
                    type="button"
                    className="underline disabled:opacity-50"
                    disabled={loading}
                    onClick={() => void handleReferenceLineChange(referenceLine ?? null)}
                  >
                    Try again
                  </button>
                </p>
              ) : (
                <p className="text-gray-500">Loading…</p>
              )}
              <p className="mt-1 text-amber-800 dark:text-amber-300">{REFERENCE_NOTICE}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
