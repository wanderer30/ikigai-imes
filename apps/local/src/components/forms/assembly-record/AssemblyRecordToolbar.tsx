"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { AvailableLine } from "@/lib/assembly/shared-records";
import { Button } from "@/components/ui/button";
import {
  LineSelect,
  automaticLine,
  needsLineSelection,
  type LineSelection,
} from "@/components/forms/assembly-record/LineSelect";
import { cn } from "@/lib/utils";

const SELECT_LINE_FIRST_MESSAGE = "Select a production line";

export function ReportDefectButton({
  onClick,
  unavailableReason,
  busy = false,
  disabledReason = null,
  variant = "default",
}: {
  onClick?: () => void;
  unavailableReason: string | null;
  busy?: boolean;
  /** Temporarily disabled (for example no line chosen yet); shown as the tooltip. */
  disabledReason?: string | null;
  variant?: "default" | "outline";
}) {
  return (
    <Button
      type="button"
      variant={variant}
      onClick={onClick}
      disabled={Boolean(unavailableReason) || busy || Boolean(disabledReason)}
      title={unavailableReason ?? disabledReason ?? undefined}
    >
      <AlertTriangle className="mr-2 size-4" aria-hidden />
      {busy ? "Starting…" : "Report Defect"}
    </Button>
  );
}

/**
 * Report Defect with the shared line rule: a fixed line (from the PMB being viewed),
 * the automatic line (zero or one available), or an explicit choice (two or more).
 */
export function AssemblyRecordToolbar({
  lines,
  fixedLineKey,
  unavailableReason,
  busy = false,
  onReportDefect,
  children,
  className,
}: {
  lines: AvailableLine[];
  fixedLineKey?: string | null;
  unavailableReason: string | null;
  busy?: boolean;
  onReportDefect: (lineKey: string | null) => void;
  children?: ReactNode;
  className?: string;
}) {
  const [chosen, setChosen] = useState<LineSelection>(undefined);
  const hasFixedLine = fixedLineKey !== undefined;
  const mustChoose = !hasFixedLine && needsLineSelection(lines);
  /** Includes null when a caller fixes the default (legacy) line for Report Defect. */
  const lineKey: string | null | undefined = hasFixedLine
    ? fixedLineKey
    : mustChoose
      ? chosen
      : automaticLine(lines);

  return (
    <div
      className={cn(
        "no-print flex flex-wrap items-center justify-between gap-3",
        className,
      )}
    >
      <div className="min-w-0">{children}</div>
      <div className="flex flex-wrap items-center gap-2">
        {mustChoose && !unavailableReason ? (
          <LineSelect lines={lines} value={chosen} onChange={setChosen} />
        ) : null}
        <ReportDefectButton
          unavailableReason={unavailableReason}
          busy={busy}
          disabledReason={lineKey === undefined ? SELECT_LINE_FIRST_MESSAGE : null}
          onClick={() => {
            if (lineKey !== undefined) onReportDefect(lineKey);
          }}
        />
      </div>
      {unavailableReason ? (
        <p className="w-full text-xs text-amber-700 dark:text-amber-400">
          Report Defect is unavailable: {unavailableReason.replace(/\.$/, "")}.
        </p>
      ) : lineKey === undefined ? (
        <p className="w-full text-right text-xs text-gray-500 dark:text-gray-400">
          {SELECT_LINE_FIRST_MESSAGE} to report a defect.
        </p>
      ) : null}
    </div>
  );
}
