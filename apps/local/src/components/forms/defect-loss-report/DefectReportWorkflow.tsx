"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { Info } from "lucide-react";
import { toast } from "sonner";
import {
  cancelDefectReportAction,
  getDefectReportAction,
  getDefectReportByKeyAction,
  startDefectReportAction,
  type DefectReportDetail,
} from "@/lib/actions/defect-report.actions";
import { canReporterCancelDefectReport, defectReportEditHref } from "@/lib/assembly/assembly-forms-ui";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { canEditSubmission } from "@/lib/submission-access";
import {
  defectProjectionNotice,
  dlrCutoverNotice,
} from "@/lib/assembly/defect-projection-notice";
import type { AssemblyWorkflowContext } from "@/lib/types/dedicated-form-edit";
import type { FormFieldRef } from "@/lib/utils/dedicated-form-helpers";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";
import {
  useAssemblyRecordWorkflow,
  type ReportDefectRequest,
} from "@/components/forms/assembly-record/useAssemblyRecordWorkflow";
import { DefectLossReportForm } from "@/components/forms/defect-loss-report/DefectLossReportForm";
import {
  clearPendingDefectEvent,
  formatReportedAt,
  readPendingDefectEvent,
  writePendingDefectEvent,
  type PendingDefectEvent,
} from "@/components/forms/defect-loss-report/pending-defect-event";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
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

type WorkflowView =
  | { kind: "idle" }
  | { kind: "pending"; event: PendingDefectEvent; prefill: Record<string, string> }
  | { kind: "submitted"; record: DefectReportDetail };

type DefectReportWorkflowProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  nurseNames?: string[];
  context: AssemblyWorkflowContext;
  /** True while the report replaces the Assembly tabs; false when back on the PMB. */
  onOpenChange: (open: boolean) => void;
};

function describePending(event: PendingDefectEvent): string {
  const { capture } = event;
  return `${formatReportedAt(capture.reportedAt)} · slot ${capture.slotLabel} · ${describeLine(capture.lineKey)}`;
}

/**
 * DLR v2 opened from PMB Report Defect: every click is one event captured on the server.
 * Shows the report in place of the Assembly tabs until it is submitted or cancelled.
 */
export function DefectReportWorkflow({
  formId,
  formVersionId,
  fields,
  nurseNames = [],
  context,
  onOpenChange,
}: DefectReportWorkflowProps) {
  const router = useRouter();
  const workflow = useAssemblyRecordWorkflow();
  const cutoverNotice = dlrCutoverNotice(context.productionDayKey, context.dlrCutoverDayKey);

  const [view, setView] = useState<WorkflowView>({ kind: "idle" });
  const [storedPending, setStoredPending] = useState<PendingDefectEvent | null>(null);
  const [conflict, setConflict] = useState<{
    request: Omit<ReportDefectRequest, "nonce">;
    pending: PendingDefectEvent;
  } | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const startingRef = useRef(false);

  useEffect(() => {
    onOpenChange(view.kind !== "idle");
  }, [view.kind, onOpenChange]);

  const openSubmitted = useCallback(async (submissionId: string) => {
    const result = await getDefectReportAction(submissionId);
    if (!result.success) {
      toast.error(result.error ?? "Unable to open the defect report.");
      setView({ kind: "idle" });
      return;
    }
    setView({ kind: "submitted", record: result.data });
  }, []);

  const registerDefectReportOpener = workflow?.registerDefectReportOpener;
  useEffect(() => {
    if (!registerDefectReportOpener) return;
    registerDefectReportOpener(openSubmitted);
    return () => registerDefectReportOpener(null);
  }, [registerDefectReportOpener, openSubmitted]);

  // A pending event from an earlier visit may already have been submitted (lost response).
  useEffect(() => {
    const pending = readPendingDefectEvent(formId);
    if (!pending) return;
    let cancelled = false;
    void (async () => {
      const result = await getDefectReportByKeyAction(pending.capture.reportId);
      if (cancelled) return;
      if (result.success && result.data) {
        clearPendingDefectEvent(formId);
        toast.info("Already submitted. Your earlier defect report was saved.");
        return;
      }
      setStoredPending(pending);
    })();
    return () => {
      cancelled = true;
    };
  }, [formId]);

  const startNewEvent = useCallback(
    async (request: Omit<ReportDefectRequest, "nonce">) => {
      if (startingRef.current) return;
      startingRef.current = true;
      try {
        const result = await startDefectReportAction(request);
        if (!result.success) {
          toast.error(result.error ?? "Unable to start a defect report.");
          return;
        }
        const event: PendingDefectEvent = {
          capture: result.data.capture,
          captureToken: result.data.captureToken,
        };
        writePendingDefectEvent(formId, event);
        setStoredPending(event);
        setView({ kind: "pending", event, prefill: result.data.prefill });
      } finally {
        startingRef.current = false;
      }
    },
    [formId],
  );

  /** A new click never replaces an unsubmitted event silently. */
  const handleReportDefect = useCallback(
    (request: Omit<ReportDefectRequest, "nonce">) => {
      const pending = readPendingDefectEvent(formId);
      if (pending) {
        setStoredPending(pending);
        setConflict({ request, pending });
        return;
      }
      void startNewEvent(request);
    },
    [formId, startNewEvent],
  );

  const request = workflow?.reportDefectRequest ?? null;
  const consumeRequest = workflow?.consumeReportDefectRequest;
  useEffect(() => {
    if (!request || !consumeRequest) return;
    consumeRequest(request.nonce);
    handleReportDefect(request);
  }, [request, consumeRequest, handleReportDefect]);

  const continuePending = useCallback((pending: PendingDefectEvent) => {
    setConflict(null);
    setView({ kind: "pending", event: pending, prefill: {} });
  }, []);

  const discardPending = useCallback(() => {
    clearPendingDefectEvent(formId);
    setStoredPending(null);
    setDiscardOpen(false);
    setView({ kind: "idle" });
  }, [formId]);

  const discardAndStart = useCallback(
    (request: Omit<ReportDefectRequest, "nonce">) => {
      clearPendingDefectEvent(formId);
      setStoredPending(null);
      setConflict(null);
      void startNewEvent(request);
    },
    [formId, startNewEvent],
  );

  const returnToPmb = useCallback(() => {
    setView({ kind: "idle" });
    router.refresh();
  }, [router]);

  const handleEventSubmitted = useCallback(() => {
    setStoredPending(null);
    returnToPmb();
  }, [returnToPmb]);

  const backToPmb = useCallback(() => {
    setView({ kind: "idle" });
    setStoredPending(readPendingDefectEvent(formId));
  }, [formId]);

  const handleCancelReport = useCallback(
    async (submissionId: string) => {
      setCancelling(true);
      try {
        const result = await cancelDefectReportAction(submissionId);
        if (!result.success) {
          toast.error(result.error ?? "Unable to cancel the defect report.");
          return;
        }
        const projection = result.data?.projection;
        toast.success(
          projection === "applied" || projection === "unchanged"
            ? "Defect report cancelled. It no longer counts toward PMB totals."
            : "Defect report cancelled.",
        );
        setCancelOpen(false);
        returnToPmb();
      } finally {
        setCancelling(false);
      }
    },
    [returnToPmb],
  );

  const conflictDialog = (
    <AlertDialog open={conflict !== null} onOpenChange={(open) => !open && setConflict(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsubmitted defect report</AlertDialogTitle>
          <AlertDialogDescription>
            You have a defect report that hasn&apos;t been submitted yet
            {conflict ? ` (${describePending(conflict.pending)})` : ""}. Continue it, or
            discard it and start a new report?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Close</AlertDialogCancel>
          <Button
            variant="outline"
            onClick={() => conflict && discardAndStart(conflict.request)}
          >
            Discard and start new
          </Button>
          <AlertDialogAction onClick={() => conflict && continuePending(conflict.pending)}>
            Continue
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const discardDialog = (
    <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard this defect report?</AlertDialogTitle>
          <AlertDialogDescription>
            It hasn&apos;t been submitted. The captured time and slot will be lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction onClick={discardPending}>Discard</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  if (view.kind === "pending") {
    return (
      <>
        {conflictDialog}
        {discardDialog}
        <DefectLossReportForm
          key={view.event.capture.reportId}
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          nurseNames={nurseNames}
          prefillValues={view.prefill}
          eventCapture={view.event}
          onEventSubmitted={handleEventSubmitted}
          notice={cutoverNotice}
          headerActions={
            <Button type="button" variant="outline" onClick={() => setDiscardOpen(true)}>
              Cancel
            </Button>
          }
        />
      </>
    );
  }

  if (view.kind === "submitted") {
    const { record } = view;
    const status = record.status;
    const cancellable = canReporterCancelDefectReport(
      { createdBy: record.createdBy, status },
      context.currentUserId,
    );
    const canEdit = canEditSubmission(
      { createdBy: record.createdBy, status, formName: DEFECT_LOSS_REPORT_FORM_NAME },
      context.currentUserId,
      context.isAdmin ? UserRole.ADMIN : UserRole.STANDARD_USER,
    );
    const projectionNotice =
      status === SubmissionStatus.CANCELLED
        ? null
        : defectProjectionNotice(record.projectionTarget, {
            lineKey: record.lineKey,
            productionDayKey: record.productionDayKey,
          });

    return (
      <>
        <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel this defect report?</AlertDialogTitle>
              <AlertDialogDescription>
                It will be removed from the PMB Defective Qty totals. The record and its history are kept.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={cancelling}>Keep</AlertDialogCancel>
              <AlertDialogAction
                disabled={cancelling}
                onClick={() => void handleCancelReport(record.submissionId)}
              >
                {cancelling ? "Cancelling..." : "Cancel report"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <DefectLossReportForm
          key={`${record.submissionId}-${record.updatedAt}`}
          formId={formId}
          formVersionId={record.formVersionId}
          fields={record.fields}
          nurseNames={nurseNames}
          mode="view"
          submissionId={record.submissionId}
          initialStatus={status}
          initialValuesByLabel={record.valuesByLabel}
          expectedUpdatedAt={record.updatedAt}
          notice={projectionNotice}
          headerActions={
            <>
              <Button type="button" variant="outline" onClick={backToPmb}>
                Back to PMB
              </Button>
              {canEdit ? (
                <ButtonLink href={defectReportEditHref(record.submissionId)} variant="outline">
                  Edit in Records
                </ButtonLink>
              ) : null}
              {cancellable ? (
                <Button type="button" variant="outline" onClick={() => setCancelOpen(true)}>
                  Cancel report
                </Button>
              ) : null}
            </>
          }
        />
      </>
    );
  }

  return (
    <>
      {conflictDialog}
      {discardDialog}
      {storedPending ? (
        <div className="no-print px-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <span className="inline-flex items-start gap-2">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              Unsubmitted defect report: {describePending(storedPending)}
            </span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setDiscardOpen(true)}>
                Discard
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const latest = readPendingDefectEvent(formId);
                  if (latest) continuePending(latest);
                  else setStoredPending(null);
                }}
              >
                Continue
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
