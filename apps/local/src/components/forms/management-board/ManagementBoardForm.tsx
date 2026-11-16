"use client";

import {
  HOT_MELT_OPTIONS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
} from "@/lib/constants/management-board";
import {
  multiLineDemoDataConfirmMessage,
  shouldShowGenerateDemoData,
} from "@/lib/management-board/generate-demo-quantities";
import { generateDemoAllLinesAction } from "@/lib/actions/generate-demo-all-lines.actions";
import { standardAssemblyLineLabel } from "@/lib/assembly/standard-assembly-lines";
import { DLR_HOURLY_DEFECT_BANNER } from "@/lib/assembly/manual-defect-entry";
import { cn } from "@/lib/utils";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import {
  differenceClass,
  slotFieldPath,
  useManagementBoard,
  type FormFieldRef,
  type SlotIndex,
  type SlotRowValues,
} from "@/components/forms/management-board/useManagementBoard";
import { DuplicateSubmissionDialog } from "@/components/forms/DuplicateSubmissionDialog";
import { SectionDivider } from "@/components/forms/shared/SectionDivider";
import { WorkerNameMultiSelect } from "@/components/forms/WorkerNameMultiSelect";
import { CategoryDefectReportDialog } from "@/components/forms/category-defect-report/CategoryDefectReportDialog";
import {
  defectEventsForLine,
  defectReportChoiceLabel,
  defectReportEditHref,
  displayedHourlyDefectQty,
  HOURLY_REPORT_BUTTON_LABEL,
  hourlyDefectTotal,
  hourlyReportDestinationForSlot,
  hourlyReportManager,
  hourlyReportRowActions,
} from "@/lib/assembly/assembly-forms-ui";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";
import { useAssemblyRecordWorkflow } from "@/components/forms/assembly-record/useAssemblyRecordWorkflow";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cancelDefectReportAction } from "@/lib/actions/defect-report.actions";
import { submissionStatusLabels } from "@/lib/constants";
import { SubmissionStatus } from "@prisma/client";
import { AlertTriangle, CheckCircle2, Info, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Controller } from "react-hook-form";

type ManagementBoardFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  workerNames?: string[];
  /** When Line No. is saved to a new key, Assembly updates its selected line. */
  onLineKeyChange?: (lineKey: string | null) => void;
} & DedicatedFormEditProps;

type ShiftKey = "shift1Slots" | "shift2Slots";

const cellInputClass =
  "w-full min-w-0 border-none bg-transparent p-0 text-sm outline-none focus:ring-0 disabled:cursor-default disabled:opacity-100 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-center text-sm font-medium text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border border-gray-300 dark:border-gray-600";

/** Shared Edit/View header cell: same grid proportions whether fields are editable or read-only. */
const headerCellClass = cn(
  "flex min-w-0 flex-col gap-0.5 border border-gray-300 p-2 dark:border-gray-600",
);
const headerLabelClass = "text-xs font-medium text-gray-700 dark:text-gray-300";
const headerHintClass = "mt-0.5 text-[10px] leading-snug text-slate-500";

/**
 * SHIFT and PRODUCTION TIME stay visible when the monitor table scrolls sideways.
 * Collapsed borders do not move with sticky cells, so while scrolled the pinned cells draw
 * their own frame; unscrolled they keep the normal borders (no doubled lines).
 * Print drops pinning: sticky cells lose their collapsed borders on paper.
 */
const pinnedClass =
  "sticky z-10 group-data-[scrolled]/monitor:shadow-[inset_0_0_0_1px_#d1d5db] dark:group-data-[scrolled]/monitor:shadow-[inset_0_0_0_1px_#4b5563] print:static";
const pinFirstColumn = cn(pinnedClass, "left-0");
/** Offset equals the SHIFT column width in MonitorColumns. */
const pinSecondColumn = cn(pinnedClass, "left-[40px]");
const pinnedPaperBg = "bg-[#fffef9] dark:bg-[#1e293b]";
const pinnedHeadBg = "bg-gray-50 dark:bg-gray-800";

/**
 * Fixed widths for the 11 monitor columns; REASON has none and takes the remaining width.
 * 40 + 88 + 6 × 60 + 128 + 92 = 708px fixed, plus a 184px reason minimum = min-w-[892px].
 */
function MonitorColumns() {
  return (
    <colgroup>
      <col className="w-[40px]" />
      <col className="w-[88px]" />
      <col className="w-[60px]" />
      <col className="w-[60px]" />
      <col className="w-[60px]" />
      <col className="w-[60px]" />
      <col className="w-[60px]" />
      <col className="w-[60px]" />
      <col className="w-[128px]" />
      <col />
      <col className="w-[92px]" />
    </colgroup>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">{message}</p>;
}

function ReadOnlyValue({
  value,
  diff,
}: {
  value: number | "" | undefined;
  diff?: boolean;
}) {
  const isEmpty = value === "" || value === undefined;
  const display = isEmpty ? "—" : String(value);
  return (
    <div
      className={cn(
        readOnlyClass,
        "tabular-nums",
        diff && !isEmpty ? differenceClass(value) : undefined,
      )}
    >
      {display}
    </div>
  );
}

function ProductionMonitorTableHead() {
  return (
    <thead>
      <tr className="bg-gray-50 dark:bg-gray-800">
        <th
          className={cn("p-1 text-xs font-semibold", borderClass, pinFirstColumn, pinnedHeadBg)}
          rowSpan={2}
        >
          SHIFT
        </th>
        <th
          className={cn("p-1 text-xs font-semibold", borderClass, pinSecondColumn, pinnedHeadBg)}
          rowSpan={2}
        >
          PRODUCTION
          <br />
          TIME
        </th>
        <th className={cn("p-1 text-center text-xs font-semibold", borderClass)} colSpan={2}>
          PLAN
        </th>
        <th className={cn("p-1 text-center text-xs font-semibold", borderClass)} colSpan={2}>
          ACTUAL
        </th>
        <th className={cn("p-1 text-center text-xs font-semibold", borderClass)} colSpan={2}>
          DIFFERENCES
        </th>
        <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
          DEFECTIVE
          <br />
          QTY
        </th>
        <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
          <span
            className="inline-flex items-center justify-center gap-1"
            title="If there is a difference in delay with respect to target, enter the reason."
          >
            REASON FOR
            <br />
            DELAY / ADVANCE
            <Info className="size-3 shrink-0 text-gray-400" aria-hidden />
          </span>
        </th>
        <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
          HOT MELT
          <br />
          CHECK / REFILL
        </th>
      </tr>
      <tr className="bg-gray-50 dark:bg-gray-800">
        {["Qty", "Sum", "Qty", "Sum", "Diff", "Sum"].map((label, i) => (
          <th key={i} className={cn("p-1 text-xs font-medium", borderClass)}>
            {label}
          </th>
        ))}
      </tr>
    </thead>
  );
}

type HourlyReport = {
  id: string;
  reportedAt: string;
  slotLabel: string;
  fgTotal: number;
  ipTotal: number;
  status: string;
  reporterName: string;
  createdBy: string;
};

/**
 * The monitor sits in a disabled fieldset while the board is in view mode, which
 * disables a native button. This uses the same MES button classes on a span so
 * + Report still opens the hour manager.
 */
function HourReportButton({ onActivate }: { onActivate: () => void }) {
  return (
    <span
      role="button"
      tabIndex={0}
      className={cn(buttonVariants({ variant: "outline", size: "xs" }), "shrink-0 print:hidden")}
      onClick={(event) => {
        event.currentTarget.focus();
        onActivate();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.currentTarget.focus();
        onActivate();
      }}
    >
      {HOURLY_REPORT_BUTTON_LABEL}
    </span>
  );
}

function isSubmissionStatus(status: string): status is SubmissionStatus {
  return status in submissionStatusLabels;
}

function HourlyDefectManager({
  slot,
  events,
  productionDate,
  lineKey,
  currentUserId,
  isAdmin,
  onClose,
}: {
  slot: string | null;
  events: HourlyReport[];
  productionDate: string;
  lineKey: string | null;
  currentUserId: string;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const plan = slot ? hourlyReportManager(events, slot) : null;
  const viewer = { userId: currentUserId, isAdmin };
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  async function confirmCancel() {
    if (!cancelId) return;
    setCancelling(true);
    try {
      const result = await cancelDefectReportAction(cancelId);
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
      setCancelId(null);
      onClose();
      router.refresh();
    } finally {
      setCancelling(false);
    }
  }

  return (
    <>
    <Dialog open={plan !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="no-print sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Defect reports{slot ? ` · ${slot}` : ""}</DialogTitle>
          <DialogDescription>
            {describeLine(lineKey)}
            {productionDate ? ` · ${productionDate}` : ""}
            {plan && slot ? ` · total ${hourlyDefectTotal(events, slot)}` : ""}
          </DialogDescription>
        </DialogHeader>
        {plan?.offer === "new-report" ? (
          <p>No open Defect Loss Reports for this hour.</p>
        ) : (
          <>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Edit or cancel a report, or start another for this hour.
            </p>
            <ul className="max-h-64 space-y-2 overflow-y-auto">
              {plan?.reports.map((report) => {
                const statusLabel = isSubmissionStatus(report.status)
                  ? submissionStatusLabels[report.status]
                  : report.status;
                const actions = hourlyReportRowActions(report, viewer);
                return (
                  <li key={report.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block font-medium">{defectReportChoiceLabel(report)}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">
                        {report.reporterName} · {statusLabel}
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      {actions.includes("edit") ? (
                        <ButtonLink
                          href={defectReportEditHref(report.id)}
                          size="xs"
                          variant="outline"
                        >
                          Edit
                        </ButtonLink>
                      ) : null}
                      {actions.includes("cancel") ? (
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
                );
              })}
            </ul>
          </>
        )}
        <DialogFooter>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
      <AlertDialog open={cancelId !== null} onOpenChange={(open) => !open && !cancelling && setCancelId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this defect report?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from the PMB Defective Qty totals. The record and its history are kept.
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

function ShiftSlotRows({
  shift,
  shiftLabel,
  slots,
  computed,
  register,
  slotErrors,
  defectsDerived,
  fieldsReadOnly,
  slotEvents,
  onOpenManager,
}: {
  shift: ShiftKey;
  shiftLabel: string;
  slots: readonly string[];
  computed: SlotRowValues[];
  register: ReturnType<typeof useManagementBoard>["form"]["register"];
  slotErrors: ReturnType<typeof useManagementBoard>["form"]["formState"]["errors"]["shift1Slots"];
  defectsDerived: boolean;
  fieldsReadOnly: boolean;
  slotEvents?: HourlyReport[];
  onOpenManager?: (slot: string) => void;
}) {
  return (
    <>
      {slots.map((slot, index) => {
        const slotIndex = index as SlotIndex;
        const calc = computed[index];
        const isFirst = index === 0;

        return (
          <tr key={`${shift}-${slot}`}>
            {isFirst ? (
              <td
                className={cn(
                  "p-1 text-center text-sm font-bold align-middle",
                  borderClass,
                  pinFirstColumn,
                  pinnedPaperBg,
                )}
                rowSpan={slots.length}
              >
                {shiftLabel}
              </td>
            ) : null}
            <td
              className={cn(
                "p-1 text-xs font-medium whitespace-nowrap",
                borderClass,
                pinSecondColumn,
                pinnedPaperBg,
              )}
            >
              {slot}
            </td>
            <td className={cn("p-1", borderClass)}>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className={cn(cellInputClass, "tabular-nums")}
                {...register(slotFieldPath(shift, slotIndex, "planQty"))}
              />
              <FieldError message={slotErrors?.[index]?.planQty?.message} />
            </td>
            <td className={cn("p-1", borderClass)}>
              <ReadOnlyValue value={calc?.planSum} />
            </td>
            <td
              className={cn("p-1", borderClass)}
              title="Actual quantity may be updated automatically by the production counter."
            >
              <ReadOnlyValue value={calc?.actualQty} />
            </td>
            <td className={cn("p-1", borderClass)}>
              <ReadOnlyValue value={calc?.actualSum} />
            </td>
            <td className={cn("p-1", borderClass)}>
              <ReadOnlyValue value={calc?.difference} diff />
            </td>
            <td className={cn("p-1", borderClass)}>
              <ReadOnlyValue value={calc?.differenceSum} diff />
            </td>
            {defectsDerived ? (
              <td className={cn("p-1", borderClass)} title="Defective Qty for this hour">
                <div className="flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <ReadOnlyValue
                      value={
                        slotEvents
                          ? displayedHourlyDefectQty(slotEvents, slot, calc?.defectiveQty)
                          : calc?.defectiveQty === "" || calc?.defectiveQty === undefined
                            ? 0
                            : calc.defectiveQty
                      }
                    />
                  </div>
                  {onOpenManager ? (
                    <HourReportButton onActivate={() => onOpenManager(slot)} />
                  ) : null}
                </div>
              </td>
            ) : (
              <td className={cn("p-1", borderClass)}>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={fieldsReadOnly}
                  className={cn(cellInputClass, "tabular-nums")}
                  {...register(slotFieldPath(shift, slotIndex, "defectiveQty"))}
                />
                <FieldError message={slotErrors?.[index]?.defectiveQty?.message} />
              </td>
            )}
            <td className={cn("p-1", borderClass)}>
              <input
                className={cellInputClass}
                {...register(slotFieldPath(shift, slotIndex, "reason"))}
              />
            </td>
            <td className={cn("p-1", borderClass)}>
              <select
                className={cn(cellInputClass, "w-full bg-transparent text-sm")}
                {...register(slotFieldPath(shift, slotIndex, "hotMelt"))}
              >
                <option value="">—</option>
                {HOT_MELT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </td>
          </tr>
        );
      })}
    </>
  );
}

export function ManagementBoardForm({
  formId,
  formVersionId,
  fields,
  workerNames = [],
  mode,
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
  expectedUpdatedAt,
  stayOnPageAfterSave = false,
  lockProductionDate = false,
  lockProductionLine = false,
  defectsDerived: initialDefectsDerived = false,
  lineKey,
  onLineKeyChange,
}: ManagementBoardFormProps) {
  const workflow = useAssemblyRecordWorkflow();
  const [demoSaving, setDemoSaving] = useState(false);
  const {
    form,
    computedShift1,
    computedShift2,
    grandTotals,
    isSubmitting,
    isSuccess,
    isEditMode,
    isViewMode,
    fieldsReadOnly,
    boardUiMode,
    boardSaveStatus,
    counterStatus,
    defectsDerived,
    boardReplacedNotice,
    saveButtonLabel,
    handleSubmit,
    handleSaveDraft,
    enterBoardEdit,
    cancelBoardEdit,
    applyDemoQuantities,
    resetForAnother,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
    refreshLiveSnapshot,
  } = useManagementBoard({
    formId,
    formVersionId,
    fields,
    mode,
    submissionId,
    initialStatus,
    initialValuesByLabel,
    backHref,
    statusOverride,
    expectedUpdatedAt,
    stayOnPageAfterSave,
    lockProductionDate,
    lockProductionLine,
    defectsDerived: initialDefectsDerived,
    lineKey,
    onLineKeyChange,
  });

  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form;
  const router = useRouter();

  const runMultiLineDemo = async () => {
    setDemoSaving(true);
    try {
      const result = await generateDemoAllLinesAction();
      if (!result.success) {
        toast.error(result.error ?? "Demo generation failed.");
        return;
      }
      const { lines, failed } = result.data;
      if (failed.length > 0) {
        toast.error(
          `Demo generation incomplete. Succeeded: ${lines.filter((l) => l.ok).map((l) => l.label).join(", ") || "none"}. Failed: ${failed.map((l) => `${l.label} (${l.error})`).join("; ")}.`,
        );
        return;
      }
      toast.success("Demo data saved for Assembly Lines 1, 2, and 3.");
      await refreshLiveSnapshot();
    } finally {
      setDemoSaving(false);
      setDemoConfirmOpen(false);
    }
  };
  const productionDate = String(watch("date") ?? "").slice(0, 10);
  const showHourReports = Boolean(workflow) && defectsDerived;
  const reportDefectReason = workflow?.reportDefectUnavailableReason ?? null;
  const lineDefectEvents = workflow
    ? defectEventsForLine(workflow.context.defectEvents, lineKey ?? null)
    : [];
  const displayedDefectTotal = defectsDerived
    ? workflow
      ? [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS].reduce((total, slot, index) => {
          const computed = index < SHIFT_1_SLOTS.length ? computedShift1 : computedShift2;
          const slotIndex = index < SHIFT_1_SLOTS.length ? index : index - SHIFT_1_SLOTS.length;
          const shown = displayedHourlyDefectQty(
            lineDefectEvents,
            slot,
            computed[slotIndex]?.defectiveQty,
          );
          return total + (shown === "" ? 0 : shown);
        }, 0)
      : grandTotals.totalDefectiveQty === "" || grandTotals.totalDefectiveQty === undefined
        ? 0
        : grandTotals.totalDefectiveQty
    : grandTotals.totalDefectiveQty;

  const approvedBy = watch("approvedBy");
  const [monitorScrolled, setMonitorScrolled] = useState(false);
  const [managedSlot, setManagedSlot] = useState<string | null>(null);
  const [categoryEditor, setCategoryEditor] = useState<{ slot: string; reportId: string | null } | null>(null);
  const [demoConfirmOpen, setDemoConfirmOpen] = useState(false);
  const showGenerateDemoData = shouldShowGenerateDemoData(fieldsReadOnly);

  function openHourReport(slot: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) return;
    if (hourlyReportDestinationForSlot(lineDefectEvents, slot) === "dlr-manager") {
      setCategoryEditor(null);
      setManagedSlot(slot);
      return;
    }
    setManagedSlot(null);
    // Open the category defect form directly (no intermediate hour-manager modal).
    setCategoryEditor({ slot, reportId: null });
  }

  async function refreshBoardAfterCategoryReport() {
    await refreshLiveSnapshot();
    router.refresh();
  }

  const boardStatusText = (() => {
    if (boardSaveStatus.kind === "saving") return "Board status: Saving...";
    if (boardSaveStatus.kind === "unsaved") return "Board status: Unsaved changes";
    if (boardSaveStatus.kind === "saved") {
      if (boardSaveStatus.at) {
        const time = boardSaveStatus.at.toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        return `Board status: Saved · ${time}`;
      }
      return "Board status: Saved";
    }
    return null;
  })();

  if (isSuccess && !isViewMode) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="h-16 w-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Submission Successful
        </h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The Production Management Board has been saved to the system.
        </p>
        <div className="flex gap-3 no-print">
          <Button onClick={resetForAnother}>Submit Another</Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {!isEditMode && !isViewMode ? (
        <DuplicateSubmissionDialog
          open={duplicateDialogOpen}
          onOpenChange={setDuplicateDialogOpen}
          existingSubmissionId={duplicateSubmissionId}
          formLabel={MANAGEMENT_BOARD_FORM_NAME}
          onSubmitAnother={confirmSubmitAnother}
        />
      ) : null}
      <div className="no-print sticky top-0 z-50 border-b border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center justify-between px-4 py-3">
          <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Production Management Board
          </h1>
          <div className="flex gap-2">
            {stayOnPageAfterSave ? (
              <>
                {boardUiMode === "view" ? (
                  <Button type="button" onClick={enterBoardEdit}>
                    Edit
                  </Button>
                ) : (
                  <>
                    {showGenerateDemoData ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDemoConfirmOpen(true)}
                        disabled={isSubmitting}
                      >
                        Generate Demo Data
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={cancelBoardEdit}
                      disabled={isSubmitting}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      form="management-board-form"
                      disabled={isSubmitting}
                    >
                      {saveButtonLabel}
                    </Button>
                  </>
                )}
                <Button type="button" variant="outline" onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" />
                  Print
                </Button>
              </>
            ) : (
              <>
                {!isEditMode && !isViewMode ? (
                  <Button type="button" variant="outline" onClick={handleSaveDraft}>
                    Save Draft
                  </Button>
                ) : null}
                {showGenerateDemoData ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDemoConfirmOpen(true)}
                    disabled={isSubmitting}
                  >
                    Generate Demo Data
                  </Button>
                ) : null}
                <Button type="button" variant="outline" onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" />
                  Print
                </Button>
                {!isViewMode ? (
                  <Button type="submit" form="management-board-form" disabled={isSubmitting}>
                    {saveButtonLabel}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
        {stayOnPageAfterSave ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-100 px-4 py-2 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-300">
            {boardStatusText ? <span>{boardStatusText}</span> : null}
            {workflow?.context.dlrV2Installed ? (
              <span>
                {defectsDerived
                  ? DLR_HOURLY_DEFECT_BANNER
                  : workflow.context.dlrCutoverDayKey
                    ? `Defective Qty: entered manually on this board (defect reports are linked from ${workflow.context.dlrCutoverDayKey})`
                    : "Defective Qty: entered manually on this board"}
              </span>
            ) : null}
            {showHourReports && reportDefectReason ? (
              <span className="text-amber-700 dark:text-amber-400">
                Report Defect is unavailable: {reportDefectReason.replace(/\.$/, "")}.
              </span>
            ) : null}
            {!workflow && /^\d{4}-\d{2}-\d{2}$/.test(productionDate) ? (
              <a
                className="underline"
                href={`/records?productionDayKey=${productionDate}`}
              >
                View this day&apos;s defect reports in Records
              </a>
            ) : null}
            {counterStatus ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    counterStatus.lastSeenAt ? "bg-emerald-500" : "bg-gray-400",
                  )}
                  aria-hidden
                />
                <span>
                  {counterStatus.label}
                  {counterStatus.detail ? ` ${counterStatus.detail}` : ""}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-gray-500">
                <span className="size-2 rounded-full bg-gray-400" aria-hidden />
                Production Counter: Checking…
              </span>
            )}
          </div>
        ) : null}
        {boardReplacedNotice ? (
          <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            <span>{boardReplacedNotice}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="ml-auto h-7"
              onClick={() => window.location.reload()}
            >
              Reload
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 p-2 xl:p-4 dark:bg-gray-950 print:bg-white print:p-0">
        <form
          id="management-board-form"
          onSubmit={handleSubmit}
          className={cn(
            "mx-auto w-full max-w-[1300px] bg-white p-3 xl:p-4 shadow-sm dark:bg-gray-900 print:max-w-none print:shadow-none",
            "papyrus-paper",
          )}
        >
          <fieldset
            disabled={fieldsReadOnly}
            className="min-w-0 border-0 p-0 disabled:opacity-100"
          >
          <h2 className="mb-4 text-center text-base font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
            Production Management Board
          </h2>

          {/* Header — same 3-column grid in Edit and View */}
          <div className="mb-4 grid grid-cols-1 text-sm sm:grid-cols-3">
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Date:</span>
              <input
                type="date"
                className={cellInputClass}
                readOnly={fieldsReadOnly || lockProductionDate || isEditMode}
                {...register("date")}
              />
              <FieldError message={errors.date?.message} />
              {isEditMode && !fieldsReadOnly ? (
                <p className={headerHintClass}>Can&apos;t be changed after the board is saved</p>
              ) : lockProductionDate ? (
                <p className={headerHintClass}>Locked to current production day</p>
              ) : null}
            </div>
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Line No.:</span>
              {lockProductionLine ? (
                <>
                  <input
                    className={cellInputClass}
                    readOnly
                    value={standardAssemblyLineLabel(lineKey ?? watch("lineNo"))}
                    tabIndex={-1}
                  />
                  <input type="hidden" {...register("lineNo")} />
                  <p className={headerHintClass}>Follows the Production line selector</p>
                </>
              ) : (
                <>
                  <input
                    className={cellInputClass}
                    placeholder="e.g. Assembly Line 1"
                    autoComplete="off"
                    readOnly={fieldsReadOnly}
                    {...register("lineNo")}
                  />
                  <FieldError message={errors.lineNo?.message} />
                  {isEditMode && !fieldsReadOnly ? (
                    <p className={headerHintClass}>
                      Changing Line No. updates this board&apos;s line. Blocked if this line already
                      has defect reports today, or if the target line already has a board.
                    </p>
                  ) : null}
                </>
              )}
            </div>
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Cycle Time (sec/pc):</span>
              <input className={cellInputClass} readOnly={fieldsReadOnly} {...register("cycleTime")} />
            </div>

            <div className={headerCellClass}>
              <span className={headerLabelClass}>Process:</span>
              <input className={cellInputClass} readOnly={fieldsReadOnly} {...register("process")} />
              <FieldError message={errors.process?.message} />
            </div>
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Part Name:</span>
              <input className={cellInputClass} readOnly={fieldsReadOnly} {...register("partName")} />
              <FieldError message={errors.partName?.message} />
            </div>
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Target Efficiency (%):</span>
              <input
                type="number"
                className={cellInputClass}
                readOnly={fieldsReadOnly}
                {...register("targetEfficiency")}
              />
            </div>

            <div className={headerCellClass}>
              <span className={headerLabelClass}>Technician:</span>
              <input
                className={cellInputClass}
                readOnly={fieldsReadOnly}
                {...register("technician")}
              />
            </div>
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Part No.:</span>
              <input className={cellInputClass} readOnly={fieldsReadOnly} {...register("partNo")} />
              <FieldError message={errors.partNo?.message} />
            </div>
            <div className={headerCellClass}>
              <span className={headerLabelClass}>Target Defect (%):</span>
              <input
                type="number"
                className={cellInputClass}
                readOnly={fieldsReadOnly}
                {...register("targetDefect")}
              />
            </div>

            <div className="grid grid-cols-1 sm:col-span-3 sm:grid-cols-2">
              <div className={headerCellClass}>
                <span className={headerLabelClass}>Worker Name 1st Shift:</span>
                <Controller
                  control={control}
                  name="workerName1st"
                  render={({ field }) => (
                    <WorkerNameMultiSelect
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      options={workerNames}
                    />
                  )}
                />
              </div>
              <div className={headerCellClass}>
                <span className={headerLabelClass}>Worker Name 2nd Shift:</span>
                <Controller
                  control={control}
                  name="workerName2nd"
                  render={({ field }) => (
                    <WorkerNameMultiSelect
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      options={workerNames}
                    />
                  )}
                />
              </div>
            </div>
          </div>

          <SectionDivider title="Production Output Monitor" />
          <div
            className="group/monitor overflow-x-auto"
            data-scrolled={monitorScrolled ? "" : undefined}
            onScroll={(event) => setMonitorScrolled(event.currentTarget.scrollLeft > 0)}
          >
            <table
              className={cn("w-full min-w-[892px] table-fixed border-collapse text-sm", borderClass)}
            >
              <MonitorColumns />
              <ProductionMonitorTableHead />
              <tbody>
                <ShiftSlotRows
                  shift="shift1Slots"
                  shiftLabel="1"
                  slots={SHIFT_1_SLOTS}
                  computed={computedShift1}
                  register={register}
                  slotErrors={errors.shift1Slots}
                  defectsDerived={defectsDerived}
                  fieldsReadOnly={fieldsReadOnly}
                  slotEvents={showHourReports ? lineDefectEvents : undefined}
                  onOpenManager={showHourReports ? openHourReport : undefined}
                />
                <ShiftSlotRows
                  shift="shift2Slots"
                  shiftLabel="2"
                  slots={SHIFT_2_SLOTS}
                  computed={computedShift2}
                  register={register}
                  slotErrors={errors.shift2Slots}
                  defectsDerived={defectsDerived}
                  fieldsReadOnly={fieldsReadOnly}
                  slotEvents={showHourReports ? lineDefectEvents : undefined}
                  onOpenManager={showHourReports ? openHourReport : undefined}
                />
                <tr className="bg-gray-50 font-medium dark:bg-gray-800">
                  <td
                    className={cn("p-1 text-xs", borderClass, pinFirstColumn, pinnedHeadBg)}
                    colSpan={2}
                  >
                    TOTALS
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.totalPlanQty} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.totalPlanSum} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.totalActualQty} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.totalActualSum} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.totalDifference} diff />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.totalDifferenceSum} diff />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={displayedDefectTotal} />
                  </td>
                  <td className={cn("p-1", borderClass)} colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>

          <SectionDivider title="Sign-off" />
          {/* Bottom sign-off */}
          <table className={cn("mt-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("w-1/2 p-2 align-top", borderClass)}>
                  <span className="text-xs font-medium">End Shift Notes:</span>
                  <textarea
                    rows={4}
                    className={cn(
                      cellInputClass,
                      "mt-1 block w-full resize-none border-b border-gray-300 dark:border-gray-600",
                    )}
                    {...register("endShiftNotes")}
                  />
                </td>
                <td className={cn("w-1/2 p-2 align-top", borderClass)}>
                  <span className="text-xs font-semibold uppercase">
                    Approved By (Manager):
                  </span>
                  <input
                    readOnly
                    tabIndex={-1}
                    value={approvedBy ?? ""}
                    placeholder="Set by manager on Records page"
                    className={cn(
                      readOnlyClass,
                      "mt-2 block w-full border-b border-gray-300 dark:border-gray-600",
                    )}
                  />
                  <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">
                    Manager approval is done on the Records page.
                  </p>
                  <input type="hidden" {...register("approvedBy")} />
                </td>
              </tr>
            </tbody>
          </table>
          </fieldset>
        </form>
        <HourlyDefectManager
          slot={managedSlot}
          events={lineDefectEvents}
          productionDate={productionDate}
          lineKey={lineKey ?? null}
          currentUserId={workflow?.context.currentUserId ?? ""}
          isAdmin={Boolean(workflow?.context.isAdmin)}
          onClose={() => setManagedSlot(null)}
        />
        <CategoryDefectReportDialog
          open={categoryEditor !== null}
          productionDayKey={productionDate}
          lineKey={lineKey ?? null}
          slotLabel={categoryEditor?.slot ?? null}
          reportId={categoryEditor?.reportId ?? null}
          onClose={() => setCategoryEditor(null)}
          onSaved={async () => {
            await refreshBoardAfterCategoryReport();
            setCategoryEditor(null);
          }}
          onBoardRefresh={refreshBoardAfterCategoryReport}
        />
        <AlertDialog open={demoConfirmOpen} onOpenChange={setDemoConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Generate demo data for all three lines?</AlertDialogTitle>
              <AlertDialogDescription>
                {stayOnPageAfterSave
                  ? multiLineDemoDataConfirmMessage()
                  : "This will set Plan Qty to 45 for every hourly slot and replace Actual Qty on completed slots with a random value between 36 and 45 on this form only. Click Save Changes afterward to persist."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={demoSaving}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={demoSaving || isSubmitting}
                onClick={(event) => {
                  event.preventDefault();
                  if (stayOnPageAfterSave) {
                    void runMultiLineDemo();
                  } else {
                    applyDemoQuantities();
                    setDemoConfirmOpen(false);
                  }
                }}
              >
                {demoSaving ? "Saving…" : "Generate Demo Data"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
