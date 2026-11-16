"use client";

import type { DefectEventListItem } from "@/lib/services/assembly-shared-records.service";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";
import { SubmissionStatusBadge } from "@/components/records/SubmissionStatusBadge";
import { formatReportedTime } from "@/components/forms/defect-loss-report/pending-defect-event";
import { cn } from "@/lib/utils";

const thClass =
  "border border-gray-300 p-1.5 text-left text-xs font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-300";
const tdClass = "border border-gray-300 p-1.5 text-sm dark:border-gray-600";

export function DefectEventsList({
  events,
  onOpen,
}: {
  events: DefectEventListItem[];
  onOpen: (submissionId: string) => void;
}) {
  if (events.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        No defect reports for this production day yet.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse">
        <thead>
          <tr className="bg-gray-50 dark:bg-gray-800">
            <th className={thClass}>Time</th>
            <th className={thClass}>Slot</th>
            <th className={thClass}>Shift</th>
            <th className={thClass}>Line</th>
            <th className={cn(thClass, "text-right")}>FG total</th>
            <th className={cn(thClass, "text-right")}>IP total</th>
            <th className={thClass}>Reporter</th>
            <th className={thClass}>Status</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr
              key={event.id}
              tabIndex={0}
              role="button"
              onClick={() => onOpen(event.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(event.id);
                }
              }}
              className={cn(
                "cursor-pointer hover:bg-blue-50 focus:bg-blue-50 focus:outline-none dark:hover:bg-gray-800 dark:focus:bg-gray-800",
                event.status === "CANCELLED" && "text-gray-400 dark:text-gray-500",
              )}
            >
              <td className={cn(tdClass, "tabular-nums")}>{formatReportedTime(event.reportedAt)}</td>
              <td className={cn(tdClass, "tabular-nums")}>{event.slotLabel}</td>
              <td className={tdClass}>{event.shift}</td>
              <td className={tdClass}>{describeLine(event.lineKey)}</td>
              <td className={cn(tdClass, "text-right tabular-nums")}>{event.fgTotal}</td>
              <td className={cn(tdClass, "text-right tabular-nums")}>{event.ipTotal}</td>
              <td className={tdClass}>{event.reporterName}</td>
              <td className={tdClass}>
                <SubmissionStatusBadge status={event.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
