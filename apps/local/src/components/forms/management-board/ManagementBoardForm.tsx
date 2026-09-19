"use client";

import {
  HOT_MELT_OPTIONS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
} from "@/lib/constants/management-board";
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
import { Button } from "@/components/ui/button";
import { CheckCircle2, Info, Printer } from "lucide-react";
import { Controller } from "react-hook-form";

type ManagementBoardFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  workerNames?: string[];
} & DedicatedFormEditProps;

type ShiftKey = "shift1Slots" | "shift2Slots";

const cellInputClass =
  "w-full min-w-0 border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-center text-sm font-medium text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border border-gray-300 dark:border-gray-600";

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
    <div className={cn(readOnlyClass, diff && !isEmpty ? differenceClass(value) : undefined)}>
      {display}
    </div>
  );
}

function ProductionMonitorTableHead() {
  return (
    <thead>
      <tr className="bg-gray-50 dark:bg-gray-800">
        <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
          SHIFT
        </th>
        <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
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

function ShiftSlotRows({
  shift,
  shiftLabel,
  slots,
  computed,
  register,
}: {
  shift: ShiftKey;
  shiftLabel: string;
  slots: readonly string[];
  computed: SlotRowValues[];
  register: ReturnType<typeof useManagementBoard>["form"]["register"];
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
                )}
                rowSpan={slots.length}
              >
                {shiftLabel}
              </td>
            ) : null}
            <td className={cn("p-1 text-xs font-medium whitespace-nowrap", borderClass)}>
              {slot}
            </td>
            <td className={cn("p-1", borderClass)}>
              <input
                type="number"
                min={0}
                className={cellInputClass}
                {...register(slotFieldPath(shift, slotIndex, "planQty"))}
              />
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
            <td className={cn("p-1", borderClass)}>
              <input
                type="number"
                min={0}
                className={cellInputClass}
                {...register(slotFieldPath(shift, slotIndex, "defectiveQty"))}
              />
            </td>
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
}: ManagementBoardFormProps) {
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
    saveButtonLabel,
    handleSubmit,
    handleSaveDraft,
    enterBoardEdit,
    cancelBoardEdit,
    resetForAnother,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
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
  });

  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form;

  const approvedBy = watch("approvedBy");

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
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 p-4 dark:bg-gray-950 print:bg-white print:p-0">
        <form
          id="management-board-form"
          onSubmit={handleSubmit}
          className={cn(
            "mx-auto w-full max-w-[1300px] bg-white p-4 shadow-sm dark:bg-gray-900 print:max-w-none print:shadow-none",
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

          {/* Header */}
          <table className={cn("mb-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Date:</span>
                  <input
                    type="date"
                    className={cellInputClass}
                    readOnly={fieldsReadOnly || lockProductionDate}
                    {...register("date")}
                  />
                  <FieldError message={errors.date?.message} />
                  {lockProductionDate ? (
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Locked to current production day
                    </p>
                  ) : null}
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Line No.:</span>
                  <input className={cellInputClass} {...register("lineNo")} />
                  <FieldError message={errors.lineNo?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Cycle Time (sec/pc):</span>
                  <input className={cellInputClass} {...register("cycleTime")} />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Process:</span>
                  <input className={cellInputClass} {...register("process")} />
                  <FieldError message={errors.process?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Part Name:</span>
                  <input className={cellInputClass} {...register("partName")} />
                  <FieldError message={errors.partName?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Target Efficiency (%):</span>
                  <input
                    type="number"
                    className={cellInputClass}
                    {...register("targetEfficiency")}
                  />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Technician:</span>
                  <input className={cellInputClass} {...register("technician")} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Part No.:</span>
                  <input className={cellInputClass} {...register("partNo")} />
                  <FieldError message={errors.partNo?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Target Defect (%):</span>
                  <input
                    type="number"
                    className={cellInputClass}
                    {...register("targetDefect")}
                  />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Worker Name 1st Shift:</span>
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
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Worker Name 2nd Shift:</span>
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
                </td>
                <td className={cn("p-1", borderClass)} />
              </tr>
            </tbody>
          </table>

          <SectionDivider title="Production Output Monitor" />
          <div className="overflow-x-auto">
            <table className={cn("w-full min-w-[1100px] border-collapse text-sm", borderClass)}>
              <ProductionMonitorTableHead />
              <tbody>
                <ShiftSlotRows
                  shift="shift1Slots"
                  shiftLabel="1"
                  slots={SHIFT_1_SLOTS}
                  computed={computedShift1}
                  register={register}
                />
                <ShiftSlotRows
                  shift="shift2Slots"
                  shiftLabel="2"
                  slots={SHIFT_2_SLOTS}
                  computed={computedShift2}
                  register={register}
                />
                <tr className="bg-gray-50 font-medium dark:bg-gray-800">
                  <td className={cn("p-1 text-xs", borderClass)} colSpan={2}>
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
                    <ReadOnlyValue value={grandTotals.totalDefectiveQty} />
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
      </div>
    </div>
  );
}
