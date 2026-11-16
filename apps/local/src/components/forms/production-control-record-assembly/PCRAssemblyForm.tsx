"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getCategoryDefectTableAction } from "@/lib/actions/category-defect-report.actions";
import { pcrCategoryReloadRequest } from "@/lib/assembly/pcr-defect-refresh";
import {
  CATEGORY_DEFECTS,
  earlierCategoryEntries,
  type CategoryShiftRow,
} from "@/lib/assembly/category-defect-report";
import {
  pcrProductionSummaryFromPrefill,
  productionDayBoundaryLabels,
} from "@/lib/assembly/pcr-production-summary";
import { displayAssemblyMetadata } from "@/lib/assembly/pmb-metadata";
import {
  ASSEMBLY_PROCESSES,
  DEFECT_CATEGORIES,
  FOURM_ITEMS,
  FOURM_REMINDER_TEXT,
  PARTS_COUNT,
  PCR_ASSEMBLY_FIELD_LABELS,
  PCR_ASSEMBLY_FORM_NAME,
  SHIFTS,
  type YesNoValue,
} from "@/lib/constants/production-control-record-assembly";
import {
  ASSEMBLY_PARTS_CATALOG,
  PART_FIELD_NA_VALUE,
} from "@/lib/constants/assembly-parts-catalog";
import { cn } from "@/lib/utils";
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
import { NameSelect } from "@/components/forms/NameSelect";
import { DateTimeSplitField } from "@/components/forms/DateTimeSplitField";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import { pcrHeaderActions } from "@/lib/assembly/assembly-forms-ui";
import {
  usePCRAssembly,
  type FormFieldRef,
  type PcrWorkflowProps,
} from "@/components/forms/production-control-record-assembly/usePCRAssembly";
import { DuplicateSubmissionDialog } from "@/components/forms/DuplicateSubmissionDialog";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { SectionDivider } from "@/components/forms/shared/SectionDivider";
import { CheckCircle2, Info, Printer } from "lucide-react";
import { Controller } from "react-hook-form";

export type PcrRecordActions = {
  editing: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onCancel: () => void;
};

type PCRAssemblyFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  shiftPrefill?: PCRAssemblyShiftPrefill | null;
  workerNames?: string[];
  nurseNames?: string[];
  /** Shared PCR: extra buttons in the sticky action bar. */
  headerActions?: ReactNode;
  /** Shared PCR: source-line selector and banners (no-print), above the results table. */
  sourcePanel?: ReactNode | ((state: { draftKeptOverPrefill: boolean }) => ReactNode);
  /** Disables Submit (create mode) with this explanation. */
  submitDisabledReason?: string | null;
  /** Shared PCR: PMB-style header (Edit, then Cancel and Save Changes); read-only until Edit. */
  recordActions?: PcrRecordActions;
} & DedicatedFormEditProps &
  PcrWorkflowProps;

const cellInputClass =
  "min-w-0 w-full border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "min-w-0 w-full border-none bg-gray-100 p-1 text-sm font-medium text-center text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const multilineClass = cn(
  cellInputClass,
  "w-full resize-none rounded border border-gray-200 p-2 dark:border-gray-700",
);

/** Wrapping cell text for catalog codes that lack spaces. */
const wrappingCellInputClass = cn(cellInputClass, "break-all leading-snug");

const borderClass = "border-gray-300 dark:border-gray-600";

const thClass = cn(
  "border border-gray-300 p-1 text-xs font-semibold leading-tight text-gray-700 dark:border-gray-600 dark:text-gray-300",
);

const tdClass = cn("min-w-0 border border-gray-300 p-1 align-top dark:border-gray-600");

/** Fit PCR tables to the content width; wrap at spaces only (no mid-word breaks). */
const pcrTableClass = "w-full table-fixed border-collapse text-sm";
const thWrapClass = cn(
  thClass,
  "whitespace-normal break-normal [overflow-wrap:normal] [word-break:normal] [hyphens:none]",
);
const thQtyClass = cn(thWrapClass, "w-[7%] text-center");
const tdQtyClass = cn(tdClass, "text-center align-middle tabular-nums");
const thLabelClass = cn(thWrapClass, "text-left");
const tdLabelClass = cn(tdClass, "break-words text-xs leading-snug");
const tdCompactClass = cn(tdClass, "align-middle text-center text-xs font-medium");

/** Production Results: 12–13px type, wrap headers at spaces, predictable column widths. */
const resultsTableClass = cn(
  "w-full table-fixed border-collapse text-[13px] leading-snug",
);
const resultsThClass = cn(
  "border border-gray-300 px-1 py-1.5 text-left text-[12px] font-semibold leading-snug text-gray-700",
  "whitespace-normal break-normal [overflow-wrap:normal] [word-break:normal] [hyphens:none]",
  "dark:border-gray-600 dark:text-gray-300",
);
const resultsTdClass = cn(
  "min-w-0 border border-gray-300 px-1 py-1 align-top text-[13px] dark:border-gray-600",
);
const resultsShiftTdClass = cn(
  resultsTdClass,
  "align-middle text-center text-[13px] font-semibold leading-snug",
);
const resultsQtyTdClass = cn(resultsTdClass, "align-middle text-center tabular-nums");
const resultsDatetimeTdClass = cn(resultsTdClass, "align-middle");
const resultsCellInputClass = cn(cellInputClass, "text-[13px]");
const resultsReadOnlyClass = cn(readOnlyClass, "text-[13px]");

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">{message}</p>;
}

function YesNoRadio({
  name,
  value,
  onChange,
}: {
  name: string;
  value: YesNoValue;
  onChange: (val: YesNoValue) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-3">
      {(["Yes", "No"] as const).map((opt) => (
        <label key={opt} className="flex cursor-pointer items-center gap-1 text-xs">
          <input
            type="radio"
            name={name}
            value={opt}
            checked={value === opt}
            onChange={() => onChange(opt)}
            className="size-3.5 accent-gray-700"
          />
          {opt}
        </label>
      ))}
    </div>
  );
}

function NaTextField({
  value,
  onChange,
  onSetNa,
  listId,
}: {
  value: string;
  onChange: (value: string) => void;
  onSetNa: () => void;
  listId: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <input
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cellInputClass}
      />
      <datalist id={listId}>
        <option value={PART_FIELD_NA_VALUE} />
      </datalist>
      <button
        type="button"
        onClick={onSetNa}
        className="shrink-0 text-[10px] font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
      >
        N/A
      </button>
    </div>
  );
}

function categoryGroupSpan(index: number): number {
  const group = CATEGORY_DEFECTS[index]!.category;
  let span = 1;
  while (
    index + span < CATEGORY_DEFECTS.length &&
    CATEGORY_DEFECTS[index + span]!.category === group
  ) {
    span += 1;
  }
  return span;
}

function storedQuantity(value: number | ""): string {
  return value === "" ? "—" : String(value);
}

export function PCRAssemblyForm({
  formId,
  formVersionId,
  fields,
  shiftPrefill,
  workerNames = [],
  nurseNames = [],
  mode,
  submissionId,
  initialStatus,
  initialValuesByLabel,
  pmbMetadata,
  backHref,
  statusOverride,
  expectedUpdatedAt,
  headerActions,
  sourcePanel,
  submitDisabledReason = null,
  recordActions,
  prefillSourceKey,
  onCreate,
  onSaved,
  persistDraft,
  defectRefreshSource,
  active = true,
  syncShiftDefectsOnActivate = false,
}: PCRAssemblyFormProps) {
  const {
    form,
    dayTotals,
    displayNumber,
    showConcessionDetails,
    hasShiftPrefill,
    draftKeptOverPrefill,
    pmbShiftPrefill,
    isSubmitting,
    isSuccess,
    isEditMode,
    isViewMode,
    handleSubmit,
    resetForAnother,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
    defectRefreshDialog,
    defectRefreshBusy,
    requestDefectRefresh,
    confirmDefectRefresh,
    dismissDefectRefresh,
  } = usePCRAssembly({
    formId,
    formVersionId,
    fields,
    shiftPrefill,
    mode,
    submissionId,
    initialStatus,
    initialValuesByLabel,
    pmbMetadata,
    backHref,
    statusOverride,
    expectedUpdatedAt,
    prefillSourceKey,
    onCreate,
    onSaved,
    persistDraft,
    defectRefreshSource,
    active,
    syncShiftDefectsOnActivate,
  });
  const recordHeader = recordActions ? pcrHeaderActions(recordActions) : null;
  const fieldsReadOnly = isViewMode || Boolean(recordHeader?.readOnly);
  const submitBlocked = !isEditMode && !isViewMode && Boolean(submitDisabledReason);
  const productionDateLocked = isEditMode || (!isViewMode && Boolean(onCreate));

  const {
    register,
    control,
    setValue,
    watch,
    formState: { errors },
  } = form;
  const sharedHeader = displayAssemblyMetadata({
    metadata: pmbMetadata,
    labels: initialValuesByLabel,
  });

  const productionDateValue = watch("productionDate");
  const storedDefectCategories = watch("defectCategories");
  const storedDefectLabels = watch("defectCategoryLabels");
  const earlierEntries = earlierCategoryEntries(
    DEFECT_CATEGORIES.map((category, index) => ({
      category,
      customLabel: storedDefectLabels?.[index],
      shift1: storedDefectCategories?.[index]?.shift1,
      shift2: storedDefectCategories?.[index]?.shift2,
    })),
  );
  const [categoryRows, setCategoryRows] = useState<CategoryShiftRow[] | null>(null);
  const sourceLineKey = defectRefreshSource?.sourceLineKey;
  useEffect(() => {
    const request = pcrCategoryReloadRequest({
      active,
      productionDayKey: String(productionDateValue ?? ""),
      sourceLineKey,
    });
    if (!request) {
      if (active) setCategoryRows(null);
      return;
    }
    let cancelled = false;
    void getCategoryDefectTableAction({
      productionDayKey: request.productionDayKey,
      lineKey: request.lineKey,
    }).then((result) => {
      if (cancelled) return;
      setCategoryRows(result.success ? result.data.rows : null);
    });
    return () => {
      cancelled = true;
    };
  }, [active, productionDateValue, sourceLineKey]);

  const productionSummary = pcrProductionSummaryFromPrefill(pmbShiftPrefill);
  const dayBoundaries = productionDayBoundaryLabels(String(productionDateValue ?? ""));

  if (isSuccess && !isViewMode) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="size-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Submission Successful
        </h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The Production Control Record (Assembly) has been saved to the system.
        </p>
        <div className="no-print flex gap-3">
          <Button onClick={resetForAnother}>Submit Another</Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" />
            Print
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {!isEditMode && !isViewMode && !onCreate ? (
        <DuplicateSubmissionDialog
          open={duplicateDialogOpen}
          onOpenChange={setDuplicateDialogOpen}
          existingSubmissionId={duplicateSubmissionId}
          formLabel={PCR_ASSEMBLY_FORM_NAME}
          onSubmitAnother={confirmSubmitAnother}
        />
      ) : null}
      <AlertDialog
        open={defectRefreshDialog !== null}
        onOpenChange={(open) => {
          if (!open) dismissDefectRefresh();
        }}
      >
        <AlertDialogContent className="data-[size=default]:max-w-md data-[size=default]:sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {defectRefreshDialog?.canApply
                ? "Refresh defect totals?"
                : "Defect totals are not available"}
            </AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line text-left">
              {defectRefreshDialog?.message}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {defectRefreshDialog?.canApply ? (
              <>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction type="button" onClick={confirmDefectRefresh}>
                  Refresh defect totals
                </AlertDialogAction>
              </>
            ) : (
              <AlertDialogCancel>Close</AlertDialogCancel>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="no-print sticky top-0 z-50 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Production Control Record (Assembly)
        </h1>
        <div className="flex flex-wrap justify-end gap-2">
          {headerActions}
          {recordActions && recordHeader ? (
            <>
              {recordHeader.showEdit ? (
                <Button type="button" onClick={recordActions.onEdit}>
                  Edit
                </Button>
              ) : null}
              {recordHeader.showCancel ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={recordActions.onCancel}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
              ) : null}
              {recordHeader.showSave ? (
                <Button
                  type="submit"
                  form="pcr-assembly-form"
                  disabled={isSubmitting || submitBlocked}
                  title={submitBlocked ? (submitDisabledReason ?? undefined) : undefined}
                >
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </Button>
              ) : null}
            </>
          ) : null}
          {defectRefreshSource && !fieldsReadOnly ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void requestDefectRefresh()}
              disabled={defectRefreshBusy || isSubmitting}
            >
              Refresh defect totals
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" />
            Print
          </Button>
          {!recordActions && !isViewMode ? (
            <Button
              type="submit"
              form="pcr-assembly-form"
              disabled={isSubmitting || submitBlocked}
              title={submitBlocked ? (submitDisabledReason ?? undefined) : undefined}
            >
              {isSubmitting
                ? isEditMode
                  ? "Saving..."
                  : "Submitting..."
                : isEditMode
                  ? "Save Changes"
                  : "Submit"}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 p-4 dark:bg-gray-950 print:bg-white print:p-0">
        <form
          id="pcr-assembly-form"
          onSubmit={handleSubmit}
          className={cn(
            "pcr-assembly-print mx-auto w-full max-w-full border bg-white shadow-sm print:max-w-none print:border-0 print:shadow-none dark:bg-gray-900",
            borderClass,
          )}
        >
          <fieldset
            disabled={fieldsReadOnly}
            className="min-w-0 border-0 p-0 disabled:opacity-100"
          >
          <div className="pcr-assembly-page-1">
            <div className={cn("flex items-start justify-between border-b px-4 py-2", borderClass)}>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                <p className="font-semibold text-gray-700 dark:text-gray-300">STANLEY</p>
                <p className="text-[10px]">Company name placeholder</p>
              </div>
              <div className="flex-1 px-4 text-center">
                <h2 className="text-base font-bold tracking-wide text-gray-900 dark:text-gray-100">
                  PRODUCTION CONTROL RECORD (ASSEMBLY)
                </h2>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Page 1 of 2</p>
            </div>

            <SectionDivider title="General Info" />
            {sharedHeader.message ? (
              <p className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
                {sharedHeader.message}
              </p>
            ) : null}
            <div className={cn("grid grid-cols-2 border-b text-sm", borderClass)}>
              <div className={cn("border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">M.O. No.</label>
                <input className={cellInputClass} {...register("moNo")} />
              </div>
              <div className="p-2">
                <label className="mb-0.5 block text-xs font-semibold">Production Date</label>
                <input
                  type="date"
                  className={cellInputClass}
                  readOnly={productionDateLocked}
                  {...register("productionDate")}
                />
                <FieldError message={errors.productionDate?.message} />
                {productionDateLocked ? (
                  <p className="no-print mt-0.5 text-[10px] text-slate-500">
                    {isEditMode
                      ? "The saved production date can't be changed"
                      : "Locked to the current production day"}
                  </p>
                ) : null}
              </div>
            </div>
            <div className={cn("grid grid-cols-2 border-b text-sm", borderClass)}>
              <div className={cn("border-r p-2", borderClass)}>
                <p className="mb-0.5 text-xs font-semibold">Process</p>
                <p className={cn(readOnlyClass, "text-left")}>{sharedHeader.process || "—"}</p>
              </div>
              <div className="p-2">
                <p className="mb-0.5 text-xs font-semibold">Line No.</p>
                <p className={cn(readOnlyClass, "text-left")}>{sharedHeader.lineNo || "—"}</p>
              </div>
            </div>

            <SectionDivider title="Production Instruction" />
            <div className={cn("grid grid-cols-12 border-b text-sm", borderClass)}>
              <div className={cn("col-span-3 border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Creation Date</label>
                <input type="date" className={cellInputClass} {...register("creationDate")} />
              </div>
              <div className={cn("col-span-3 border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Part Name</label>
                <input readOnly className={cn(cellInputClass, readOnlyClass, "text-left")} {...register("partName")} />
              </div>
              <div className={cn("col-span-3 border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Production Plan Qty</label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  className={cellInputClass}
                  {...register("productionPlanQuantity")}
                />
                <FieldError message={errors.productionPlanQuantity?.message} />
              </div>
              <div className={cn("col-span-3 p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Part No.</label>
                <input readOnly className={cn(cellInputClass, readOnlyClass, "text-left")} {...register("partNumber")} />
              </div>
              <div className={cn("col-span-12 border-t p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Production Instruction</label>
                <textarea
                  rows={2}
                  className={cn(cellInputClass, "resize-none")}
                  {...register("productionInstruction")}
                />
              </div>
            </div>

            <SectionDivider title="Production Results" />
            {typeof sourcePanel === "function" ? sourcePanel({ draftKeptOverPrefill }) : sourcePanel}
            {hasShiftPrefill && (
              <div className="no-print mx-3 mb-2 flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Good and defect quantities are prefilled from today&apos;s Production
                  Management Board for the selected line.
                </span>
              </div>
            )}
            <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
              PRODUCTION RESULTS
            </p>
            <table className={resultsTableClass}>
                <colgroup>
                  {/* Shift / qty / break compact; Start+End wide enough for date+time; processes + names usable */}
                  <col style={{ width: "5.5%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col style={{ width: "6%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "11%" }} />
                  {ASSEMBLY_PROCESSES.map((name) => (
                    <col key={name} style={{ width: "7.5%" }} />
                  ))}
                  <col style={{ width: "8.5%" }} />
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "5%" }} />
                </colgroup>
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className={cn(resultsThClass, "text-center")}>Shift</th>
                    <th className={cn(resultsThClass, "text-center")}>Good Quantity</th>
                    <th className={cn(resultsThClass, "text-center")}>Defect Quantity</th>
                    <th className={cn(resultsThClass, "text-center")}>Start Time</th>
                    <th className={cn(resultsThClass, "text-center")}>End Time</th>
                    {ASSEMBLY_PROCESSES.map((name, i) => (
                      <th key={name} className={cn(resultsThClass, "text-center")}>
                        <span className="block">Process {i + 1}</span>
                        <span className="mt-0.5 block font-normal text-[12px] leading-snug">
                          {name}
                        </span>
                      </th>
                    ))}
                    <th className={cn(resultsThClass, "text-center")}>Prod. Inspector</th>
                    <th className={cn(resultsThClass, "text-center")}>Line Nurse</th>
                    <th className={cn(resultsThClass, "text-center")}>Break (min)</th>
                  </tr>
                </thead>
                <tbody>
                  {SHIFTS.map((shiftLabel, shiftIndex) => (
                    <tr key={shiftLabel}>
                      <td className={resultsShiftTdClass}>{shiftLabel}</td>
                      <td className={resultsQtyTdClass}>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          className={cn(resultsCellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.completedQuantity`)}
                        />
                        <FieldError
                          message={errors.productionShifts?.[shiftIndex]?.completedQuantity?.message}
                        />
                      </td>
                      <td className={resultsQtyTdClass}>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          className={cn(resultsCellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.defectQuantity`)}
                        />
                        <FieldError
                          message={errors.productionShifts?.[shiftIndex]?.defectQuantity?.message}
                        />
                      </td>
                      <td className={resultsDatetimeTdClass}>
                        <Controller
                          control={control}
                          name={`productionShifts.${shiftIndex}.startTime`}
                          render={({ field }) => (
                            <DateTimeSplitField
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              className="items-center text-center"
                            />
                          )}
                        />
                      </td>
                      <td className={resultsDatetimeTdClass}>
                        <Controller
                          control={control}
                          name={`productionShifts.${shiftIndex}.endTime`}
                          render={({ field }) => (
                            <DateTimeSplitField
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              className="items-center text-center"
                            />
                          )}
                        />
                      </td>
                      {ASSEMBLY_PROCESSES.map((_, processIndex) => (
                        <td key={processIndex} className={resultsTdClass}>
                          <Controller
                            control={control}
                            name={`productionShifts.${shiftIndex}.processWorkers.${processIndex}`}
                            render={({ field }) => (
                              <NameSelect
                                value={field.value ?? ""}
                                onChange={field.onChange}
                                options={workerNames}
                                className="min-w-0 text-center text-[13px]"
                              />
                            )}
                          />
                        </td>
                      ))}
                      <td className={resultsTdClass}>
                        <input
                          className={cn(resultsCellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.productionInspector`)}
                        />
                      </td>
                      <td className={resultsTdClass}>
                        <Controller
                          control={control}
                          name={`productionShifts.${shiftIndex}.lineNurse`}
                          render={({ field }) => (
                            <NameSelect
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              options={nurseNames}
                              className="min-w-0 text-center text-[13px]"
                            />
                          )}
                        />
                      </td>
                      <td className={resultsQtyTdClass}>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          className={cn(resultsCellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.breakTimeMinutes`)}
                        />
                        <FieldError
                          message={errors.productionShifts?.[shiftIndex]?.breakTimeMinutes?.message}
                        />
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-gray-100 font-semibold dark:bg-gray-800">
                    <td className={resultsShiftTdClass}>Day Summary</td>
                    <td className={resultsQtyTdClass}>
                      <input
                        className={resultsReadOnlyClass}
                        readOnly
                        tabIndex={-1}
                        value={displayNumber(dayTotals.totalCompleted)}
                      />
                    </td>
                    <td className={resultsQtyTdClass}>
                      <input
                        className={resultsReadOnlyClass}
                        readOnly
                        tabIndex={-1}
                        value={displayNumber(dayTotals.totalDefect)}
                      />
                    </td>
                    <td className={resultsDatetimeTdClass}>
                      <Controller
                        control={control}
                        name="daySummary.startTimeDay"
                        render={({ field }) => (
                          <DateTimeSplitField
                            value={field.value ?? ""}
                            onChange={field.onChange}
                            className="items-center text-center"
                          />
                        )}
                      />
                    </td>
                    <td className={resultsDatetimeTdClass}>
                      <Controller
                        control={control}
                        name="daySummary.endTimeDay"
                        render={({ field }) => (
                          <DateTimeSplitField
                            value={field.value ?? ""}
                            onChange={field.onChange}
                            className="items-center text-center"
                          />
                        )}
                      />
                    </td>
                    <td className={resultsTdClass} colSpan={ASSEMBLY_PROCESSES.length + 3} />
                  </tr>
                </tbody>
              </table>

            <p className={cn("border-b border-t px-3 py-1 text-xs font-bold", borderClass)}>
              PRODUCTION SUMMARY
            </p>
            <table className={pcrTableClass}>
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900">
                  <th className={cn(thWrapClass, "w-1/4")}>Total Good Quantity</th>
                  <th className={cn(thWrapClass, "w-1/4")}>Total Defect Quantity</th>
                  <th className={cn(thWrapClass, "w-1/4")}>Start Time (Day)</th>
                  <th className={cn(thWrapClass, "w-1/4")}>End Time (Day)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={tdQtyClass}>
                    <input
                      className={readOnlyClass}
                      readOnly
                      tabIndex={-1}
                      value={
                        productionSummary
                          ? displayNumber(productionSummary.totalCompletedQuantity)
                          : "—"
                      }
                    />
                  </td>
                  <td className={tdQtyClass}>
                    <input
                      className={readOnlyClass}
                      readOnly
                      tabIndex={-1}
                      value={
                        productionSummary
                          ? displayNumber(productionSummary.totalDefectQuantity)
                          : "—"
                      }
                    />
                  </td>
                  <td className={cn(tdQtyClass, "break-words text-xs leading-snug")}>
                    {dayBoundaries?.start ?? "—"}
                  </td>
                  <td className={cn(tdQtyClass, "break-words text-xs leading-snug")}>
                    {dayBoundaries?.end ?? "—"}
                  </td>
                </tr>
              </tbody>
            </table>

            <SectionDivider title="In-Process Defects" />
            <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
              QUANTITY OF IN-PROCESS DEFECTS
            </p>
            <table className={pcrTableClass}>
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900">
                  <th className={cn(thLabelClass, "w-[22%]")}>Category</th>
                  <th className={cn(thLabelClass, "w-[42%]")}>Sub-Category</th>
                  <th className={thQtyClass}>Shift 1</th>
                  <th className={thQtyClass}>Shift 2</th>
                  <th className={thQtyClass}>Total</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORY_DEFECTS.map((defect, index) => {
                  const start =
                    index === 0 || CATEGORY_DEFECTS[index - 1]!.category !== defect.category;
                  const row = categoryRows?.find((item) => item.key === defect.key);
                  return (
                    <tr key={defect.key}>
                      {start ? (
                        <td
                          rowSpan={categoryGroupSpan(index)}
                          className={cn(tdLabelClass, "align-middle font-semibold")}
                        >
                          {defect.category}
                        </td>
                      ) : null}
                      <td className={tdLabelClass}>{defect.label}</td>
                      {(["shift1", "shift2", "total"] as const).map((column) => (
                        <td key={column} className={tdQtyClass}>
                          <input
                            className={readOnlyClass}
                            readOnly
                            tabIndex={-1}
                            value={displayNumber(row?.[column] ?? 0)}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {earlierEntries.length > 0 ? (
              <>
                <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
                  Earlier category entries
                </p>
                <table className={pcrTableClass}>
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-900">
                      <th className={cn(thLabelClass, "w-[58%]")}>Category</th>
                      <th className={thQtyClass}>Shift 1</th>
                      <th className={thQtyClass}>Shift 2</th>
                      <th className={thQtyClass}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {earlierEntries.map((entry) => (
                      <tr key={entry.category}>
                        <td className={tdLabelClass}>{entry.category}</td>
                        <td className={tdQtyClass}>
                          <input
                            className={readOnlyClass}
                            readOnly
                            tabIndex={-1}
                            value={storedQuantity(entry.shift1)}
                          />
                        </td>
                        <td className={tdQtyClass}>
                          <input
                            className={readOnlyClass}
                            readOnly
                            tabIndex={-1}
                            value={storedQuantity(entry.shift2)}
                          />
                        </td>
                        <td className={tdQtyClass}>
                          <input
                            className={readOnlyClass}
                            readOnly
                            tabIndex={-1}
                            value={String(entry.total)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : null}

            <SectionDivider title="4M & Concessions" />
            <div className={cn("grid grid-cols-2 border-t", borderClass)}>
              <div className={cn("border-r", borderClass)}>
                <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
                  4M CHANGES
                </p>
                <p className="border-b px-3 py-1 text-xs italic text-amber-700 dark:text-amber-400">
                  {FOURM_REMINDER_TEXT}
                </p>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-900">
                      <th className={thClass}>Item</th>
                      {SHIFTS.map((shift) => (
                        <th key={shift} className={thClass}>
                          {shift}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {FOURM_ITEMS.map((item) => (
                      <tr key={item}>
                        <td className={cn(tdClass, "font-medium")}>{item}</td>
                        {(["shift1", "shift2"] as const).map((shiftKey) => (
                          <td key={shiftKey} className={tdClass}>
                            <YesNoRadio
                              name={`fourM-${item}-${shiftKey}`}
                              value={watch(`fourM.${item}.${shiftKey}`) as YesNoValue}
                              onChange={(val) =>
                                setValue(`fourM.${item}.${shiftKey}`, val, { shouldDirty: true })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
                  CONCESSIONS
                </p>
                <div className="space-y-2 p-3 text-sm">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      Description of Concessions
                    </label>
                    <YesNoRadio
                      name="descriptionOfConcessions"
                      value={watch("descriptionOfConcessions") as YesNoValue}
                      onChange={(val) =>
                        setValue("descriptionOfConcessions", val === "" ? "No" : val, {
                          shouldDirty: true,
                        })
                      }
                    />
                    <FieldError message={errors.descriptionOfConcessions?.message} />
                  </div>
                  {showConcessionDetails && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Concession Details</label>
                      <textarea rows={3} className={multilineClass} {...register("concessionDetails")} />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      {PCR_ASSEMBLY_FIELD_LABELS.firstArticleContent}
                    </label>
                    <textarea
                      rows={3}
                      className={multilineClass}
                      placeholder="Describe first article content..."
                      {...register("firstArticleContent")}
                    />
                  </div>
                </div>
              </div>
            </div>

            <SectionDivider title="Sign-off" />
            <div className="space-y-2 p-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-semibold">Sign-off Remarks</label>
                <textarea rows={3} className={multilineClass} {...register("signOffRemarks")} />
              </div>
            </div>
            <div className={cn("grid grid-cols-3 border-t text-sm", borderClass)}>
              <div className={cn("border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">
                  Confirmed By (Supervisor)
                </label>
                <input className={cellInputClass} {...register("confirmedBy")} />
              </div>
              <div className={cn("border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Approved By (Manager)</label>
                <input className={cellInputClass} {...register("approvedBy")} />
              </div>
              <div className="p-2">
                <label className="mb-0.5 block text-xs font-semibold">
                  Issued By (Supervisor/Group Head)
                </label>
                <input className={cellInputClass} {...register("issuedBy")} />
              </div>
            </div>
          </div>

          <div className="pcr-assembly-page-2 print:break-before-page">
            <SectionDivider title="Parts List" />
            <div className={cn("flex items-start justify-between border-b px-4 py-2", borderClass)}>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                <p className="font-semibold text-gray-700 dark:text-gray-300">STANLEY</p>
                <p className="text-[10px]">Company name placeholder</p>
              </div>
              <div className="flex-1 px-4 text-center">
                <h2 className="text-base font-bold tracking-wide text-gray-900 dark:text-gray-100">
                  PRODUCTION CONTROL RECORD (ASSEMBLY)
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">Parts List</p>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Page 2 of 2</p>
            </div>

            {ASSEMBLY_PARTS_CATALOG.length > 0 && (
              <p className="mb-2 px-1 text-xs text-gray-500 dark:text-gray-400">
                Part name and part number are prefilled from the reference list. Use N/A for lot
                and marking fields when not applicable.
              </p>
            )}
            <table className={pcrTableClass}>
                <colgroup>
                  <col className="w-[4%]" />
                  <col className="w-[24%]" />
                  <col className="w-[14%]" />
                  <col className="w-[5%]" />
                  <col className="w-[6%]" />
                  <col className="w-[11%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9%]" />
                </colgroup>
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className={thWrapClass}>No.</th>
                    <th className={thLabelClass}>Part Name</th>
                    <th className={thLabelClass}>Part Number</th>
                    <th className={cn(thWrapClass, "text-center")}>Qty</th>
                    <th className={cn(thWrapClass, "text-center")}>Loss Qty</th>
                    <th className={thLabelClass}>Supplier</th>
                    <th className={thWrapClass}>Start Lot</th>
                    <th className={thWrapClass}>Middle Lot</th>
                    <th className={thWrapClass}>End Lot</th>
                    <th className={thLabelClass}>Regarding Marking</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: PARTS_COUNT }, (_, index) => (
                    <tr key={index}>
                      <td className={tdCompactClass}>{index + 1}</td>
                      <td className={tdLabelClass}>
                        <textarea
                          rows={2}
                          className={cn(wrappingCellInputClass, "min-h-[2.5rem] resize-y")}
                          {...register(`parts.${index}.partName`)}
                        />
                      </td>
                      <td className={tdLabelClass}>
                        <textarea
                          rows={2}
                          className={cn(wrappingCellInputClass, "min-h-[2.5rem] resize-y")}
                          {...register(`parts.${index}.partNumber`)}
                        />
                      </td>
                      <td className={tdQtyClass}>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          className={cn(cellInputClass, "text-center")}
                          {...register(`parts.${index}.quantity`)}
                        />
                        <FieldError message={errors.parts?.[index]?.quantity?.message} />
                      </td>
                      <td className={tdQtyClass}>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          className={cn(cellInputClass, "text-center")}
                          {...register(`parts.${index}.lossQuantity`)}
                        />
                        <FieldError message={errors.parts?.[index]?.lossQuantity?.message} />
                      </td>
                      <td className={tdLabelClass}>
                        <input
                          className={wrappingCellInputClass}
                          {...register(`parts.${index}.supplier`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <Controller
                          control={control}
                          name={`parts.${index}.startLotNo`}
                          render={({ field }) => (
                            <NaTextField
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              onSetNa={() =>
                                setValue(`parts.${index}.startLotNo`, PART_FIELD_NA_VALUE, {
                                  shouldDirty: true,
                                })
                              }
                              listId={`part-${index}-start-lot`}
                            />
                          )}
                        />
                      </td>
                      <td className={tdClass}>
                        <Controller
                          control={control}
                          name={`parts.${index}.middleLotNo`}
                          render={({ field }) => (
                            <NaTextField
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              onSetNa={() =>
                                setValue(`parts.${index}.middleLotNo`, PART_FIELD_NA_VALUE, {
                                  shouldDirty: true,
                                })
                              }
                              listId={`part-${index}-middle-lot`}
                            />
                          )}
                        />
                      </td>
                      <td className={tdClass}>
                        <Controller
                          control={control}
                          name={`parts.${index}.endLotNo`}
                          render={({ field }) => (
                            <NaTextField
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              onSetNa={() =>
                                setValue(`parts.${index}.endLotNo`, PART_FIELD_NA_VALUE, {
                                  shouldDirty: true,
                                })
                              }
                              listId={`part-${index}-end-lot`}
                            />
                          )}
                        />
                      </td>
                      <td className={tdClass}>
                        <Controller
                          control={control}
                          name={`parts.${index}.regardingMarking`}
                          render={({ field }) => (
                            <NaTextField
                              value={field.value ?? ""}
                              onChange={field.onChange}
                              onSetNa={() =>
                                setValue(`parts.${index}.regardingMarking`, PART_FIELD_NA_VALUE, {
                                  shouldDirty: true,
                                })
                              }
                              listId={`part-${index}-marking`}
                            />
                          )}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>
          </fieldset>
        </form>
      </div>
    </div>
  );
}
