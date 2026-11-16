"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadCategoryDefectFormAction } from "@/lib/actions/category-defect-report.actions";
import { CategoryDefectReportForm } from "@/components/forms/category-defect-report/CategoryDefectReportForm";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CategoryDefectFormModel } from "@/lib/services/category-defect-report.service";

type CategoryDefectReportDialogProps = {
  open: boolean;
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string | null;
  reportId?: string | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  onBoardRefresh: () => void | Promise<void>;
};

export function CategoryDefectReportDialog({
  open,
  productionDayKey,
  lineKey,
  slotLabel,
  reportId: requestedReportId = null,
  onClose,
  onSaved,
  onBoardRefresh: _onBoardRefresh,
}: CategoryDefectReportDialogProps) {
  void _onBoardRefresh;
  const [reportId, setReportId] = useState<string | null>(requestedReportId);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<CategoryDefectFormModel | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const confirmingRef = useRef(false);
  const slotKey = `${productionDayKey}:${lineKey ?? ""}:${slotLabel ?? ""}:${requestedReportId ?? ""}`;
  const [loadedSlotKey, setLoadedSlotKey] = useState(slotKey);
  if (loadedSlotKey !== slotKey) {
    setLoadedSlotKey(slotKey);
    setReportId(requestedReportId);
    setDirty(false);
    setConfirmDiscard(false);
  }

  useEffect(() => {
    if (!open || !slotLabel) return;
    let cancelled = false;
    setStatus("loading");
    setError(null);
    void loadCategoryDefectFormAction({
      productionDayKey,
      lineKey,
      slotLabel,
      reportId,
    })
      .then((result) => {
        if (cancelled) return;
        if (!result.success) {
          setModel(null);
          setStatus("error");
          setError(result.error || "Unable to open this category defect report.");
          return;
        }
        setModel(result.data);
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setModel(null);
        setStatus("error");
        setError("Unable to open this category defect report.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, productionDayKey, lineKey, slotLabel, reportId, attempt]);

  const requestClose = useCallback(
    (details?: { cancel: () => void }) => {
      if (busy) {
        details?.cancel();
        return;
      }
      if (dirty) {
        details?.cancel();
        setConfirmDiscard(true);
        return;
      }
      onClose();
    },
    [busy, dirty, onClose],
  );

  function confirmDiscardChanges() {
    confirmingRef.current = true;
    setConfirmDiscard(false);
    onClose();
  }

  function keepEditing() {
    confirmingRef.current = false;
    setConfirmDiscard(false);
  }

  const handleDirtyChange = useCallback((next: boolean) => {
    setDirty(next);
  }, []);

  const handleBusyChange = useCallback((next: boolean) => {
    setBusy(next);
  }, []);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next, details) => {
          if (next) return;
          requestClose(details);
        }}
      >
        <DialogContent
          className="flex h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-[calc(100%-0.5rem)] max-w-[calc(100%-0.5rem)] flex-col gap-0 overflow-hidden p-0 sm:h-auto sm:max-h-[min(900px,calc(100dvh-2rem))] sm:w-full sm:max-w-4xl"
        >
          <DialogHeader className="shrink-0 gap-1 border-b px-4 py-3">
            <DialogTitle>Report Defect</DialogTitle>
            <DialogDescription className="text-base font-semibold text-foreground">
              {productionDayKey}
              {slotLabel ? ` · ${slotLabel}` : ""}
            </DialogDescription>
          </DialogHeader>
          {status === "ready" && model && slotLabel ? (
            <CategoryDefectReportForm
              key={`${model.slotLabel}:${model.report?.id ?? "new"}:${model.report?.status ?? "new"}`}
              presentation="dialog"
              productionDayKey={model.productionDayKey}
              lineKey={model.lineKey}
              slotLabel={model.slotLabel}
              process={model.process}
              lineNo={model.lineNo}
              partName={model.partName}
              partNo={model.partNo}
              message={model.message}
              report={model.report}
              hourReports={model.hourReports}
              onSaved={onSaved}
              onDismiss={() => requestClose()}
              onDirtyChange={handleDirtyChange}
              onBusyChange={handleBusyChange}
            />
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
                {status === "error" ? (
                  <div role="alert" className="space-y-2">
                    <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
                    <Button type="button" variant="outline" onClick={() => setAttempt((current) => current + 1)}>
                      Retry
                    </Button>
                  </div>
                ) : (
                  <p role="status" className="text-sm text-gray-600 dark:text-gray-300">
                    Loading this category defect report.
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2 border-t border-gray-300 px-3 py-1.5 dark:border-gray-600">
                <Button type="button" variant="outline" onClick={() => requestClose()}>
                  Cancel
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={confirmDiscard}
        onOpenChange={(next) => {
          if (next) return;
          if (confirmingRef.current) {
            confirmingRef.current = false;
            return;
          }
          keepEditing();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard entered quantities?</AlertDialogTitle>
            <AlertDialogDescription>
              The quantities you entered will not be saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction type="button" onClick={confirmDiscardChanges}>
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
