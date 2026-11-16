"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  cancelCategoryDefectReportAction,
  loadCategoryDefectFormAction,
} from "@/lib/actions/category-defect-report.actions";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";
import { categoryHourTotal } from "@/lib/assembly/assembly-forms-ui";
import { submissionStatusLabels } from "@/lib/constants";
import type { CategoryDefectHourReport } from "@/lib/services/category-defect-report.service";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type CategoryHourManagerProps = {
  open: boolean;
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string | null;
  onClose: () => void;
  onOpenReport: (reportId: string | null) => void;
  onBoardRefresh: () => void | Promise<void>;
};

function reportTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "Report";
  return date.toLocaleTimeString("en-PH", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

function statusLabel(status: string): string {
  return status in submissionStatusLabels
    ? submissionStatusLabels[status as keyof typeof submissionStatusLabels]
    : status;
}

export function CategoryHourManager({
  open,
  productionDayKey,
  lineKey,
  slotLabel,
  onClose,
  onOpenReport,
  onBoardRefresh,
}: CategoryHourManagerProps) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [error, setError] = useState<string | null>(null);
  const [reports, setReports] = useState<CategoryDefectHourReport[]>([]);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!open || !slotLabel) return;
    let cancelled = false;
    setStatus("loading");
    setError(null);
    void loadCategoryDefectFormAction({
      productionDayKey,
      lineKey,
      slotLabel,
    })
      .then((result) => {
        if (cancelled) return;
        if (!result.success) {
          setReports([]);
          setStatus("error");
          setError(result.error || "Unable to open the reports for this hour.");
          return;
        }
        setReports(result.data.hourReports);
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setReports([]);
        setStatus("error");
        setError("Unable to open the reports for this hour.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, productionDayKey, lineKey, slotLabel, attempt]);

  async function confirmCancel() {
    if (!cancelId) return;
    setCancelling(true);
    try {
      const result = await cancelCategoryDefectReportAction(cancelId);
      if (!result.success) {
        toast.error(result.error ?? "Unable to cancel the category defect report.");
        return;
      }
      toast.success("Category defect report cancelled. The record is kept.");
      setCancelId(null);
      await onBoardRefresh();
      setAttempt((current) => current + 1);
    } finally {
      setCancelling(false);
    }
  }

  const total = categoryHourTotal(reports);

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && !cancelling && onClose()}>
        <DialogContent className="no-print sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Defect reports{slotLabel ? ` · ${slotLabel}` : ""}</DialogTitle>
            <DialogDescription>
              {describeLine(lineKey)}
              {productionDayKey ? ` · ${productionDayKey}` : ""}
              {status === "ready" ? ` · total ${total}` : ""}
            </DialogDescription>
          </DialogHeader>
          {status === "error" ? (
            <div role="alert" className="space-y-2">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
              <Button type="button" variant="outline" onClick={() => setAttempt((current) => current + 1)}>
                Retry
              </Button>
            </div>
          ) : status === "loading" ? (
            <p role="status" className="text-sm text-gray-600 dark:text-gray-300">
              Loading the reports for this hour.
            </p>
          ) : reports.length === 0 ? (
            <p>No category defect reports for this hour.</p>
          ) : (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Edit or cancel a report, or start another for this hour.
              </p>
              <ul className="max-h-64 space-y-2 overflow-y-auto">
                {reports.map((report) => (
                  <li key={report.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {reportTime(report.createdAt)} · {report.total}
                        {report.status === "CANCELLED" ? ", cancelled" : ""}
                      </span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">
                        {report.reporterName || "Category defect report"} · {statusLabel(report.status)}
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => onOpenReport(report.id)}
                      >
                        {report.canEdit ? "Edit" : "Open"}
                      </Button>
                      {report.canCancel ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => setCancelId(report.id)}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <DialogFooter>
            {status === "ready" ? (
              <Button type="button" size="sm" onClick={() => onOpenReport(null)}>
                New report
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={cancelId !== null} onOpenChange={(next) => !next && !cancelling && setCancelId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this category defect report?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from the PMB Defective Qty total. The record and its history are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Keep</AlertDialogCancel>
            <AlertDialogAction disabled={cancelling} onClick={() => void confirmCancel()}>
              {cancelling ? "Cancelling..." : "Cancel report"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
