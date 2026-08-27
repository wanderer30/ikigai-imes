"use client";

import type { ReactNode } from "react";
import {
  DEFECT_CODES,
  DEFECT_LOSS_REPORT_FORM_NAME,
  FG_ROWS,
  IP_PARTS_DEFECT_CODES,
  IP_ROWS,
} from "@/lib/constants/defect-loss-report";
import { DefectCodeReference } from "@/components/forms/defect-loss-report/DefectCodeReference";
import { IpPartsCodeReference } from "@/components/forms/defect-loss-report/IpPartsCodeReference";
import { cn } from "@/lib/utils";
import { NameSelect } from "@/components/forms/NameSelect";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import {
  defectRowFieldPath,
  useDefectLossReport,
  type DefectRowValues,
  type FormFieldRef,
} from "@/components/forms/defect-loss-report/useDefectLossReport";
import { DuplicateSubmissionDialog } from "@/components/forms/DuplicateSubmissionDialog";
import { SectionDivider } from "@/components/forms/shared/SectionDivider";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Info, Printer } from "lucide-react";
import { Controller } from "react-hook-form";

type DefectLossReportFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  prefillValues?: Record<string, string>;
  nurseNames?: string[];
} & DedicatedFormEditProps;

const cellInputClass =
  "w-full min-w-0 border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-center text-sm font-medium text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border border-gray-300 dark:border-gray-600";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">{message}</p>;
}

function ReadOnlyTotal({ value }: { value: number | "" | undefined }) {
  const isEmpty = value === "" || value === undefined;
  const display = isEmpty ? "—" : String(value);
  return <div className={readOnlyClass}>{display}</div>;
}

function DefectTableSection({
  title,
  sectionKey,
  rowCount,
  overallTotal,
  computedRows,
  register,
  control,
  headerAction,
  defectCodeOptions,
}: {
  title: string;
  sectionKey: "fgRows" | "ipRows";
  rowCount: number;
  overallTotal: number;
  computedRows: DefectRowValues[];
  register: ReturnType<typeof useDefectLossReport>["form"]["register"];
  control: ReturnType<typeof useDefectLossReport>["form"]["control"];
  headerAction?: ReactNode;
  defectCodeOptions?: readonly string[];
}) {
  return (
    <div className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
          {title}
        </h3>
        {headerAction}
      </div>
      <div className="overflow-x-auto">
        <table className={cn("w-full min-w-[800px] border-collapse text-sm", borderClass)}>
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800">
              <th className={cn("p-1 text-xs font-semibold", borderClass)}>No.</th>
              <th className={cn("p-1 text-xs font-semibold", borderClass)}>
                Defect Code/Name
              </th>
              <th className={cn("p-1 text-xs font-semibold", borderClass)}>Process Name</th>
              <th className={cn("p-1 text-xs font-semibold", borderClass)}>
                Operator/Inspector
              </th>
              <th className={cn("p-1 text-xs font-semibold", borderClass)}>Defect Qty</th>
              <th className={cn("p-1 text-xs font-semibold", borderClass)}>Total</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rowCount }, (_, index) => {
              const row = computedRows[index];
              return (
              <tr key={`${sectionKey}-${index}`}>
                <td className={cn("p-1 text-center text-xs", borderClass)}>{index + 1}</td>
                <td className={cn("p-1", borderClass)}>
                  {defectCodeOptions ? (
                    <Controller
                      control={control}
                      name={defectRowFieldPath(sectionKey, index, "defectCodeName") as `fgRows.${number}.defectCodeName` | `ipRows.${number}.defectCodeName`}
                      render={({ field }) => (
                        <NameSelect
                          value={field.value ?? ""}
                          onChange={field.onChange}
                          options={[...defectCodeOptions]}
                          className="text-xs"
                        />
                      )}
                    />
                  ) : (
                    <input
                      className={cellInputClass}
                      list="defect-codes"
                      {...register(defectRowFieldPath(sectionKey, index, "defectCodeName"))}
                    />
                  )}
                </td>
                <td className={cn("p-1", borderClass)}>
                  <input
                    className={cellInputClass}
                    {...register(defectRowFieldPath(sectionKey, index, "processName"))}
                  />
                </td>
                <td className={cn("p-1", borderClass)}>
                  <input
                    className={cellInputClass}
                    {...register(defectRowFieldPath(sectionKey, index, "operatorInspector"))}
                  />
                </td>
                <td className={cn("p-1", borderClass)}>
                  <input
                    type="number"
                    min={0}
                    className={cellInputClass}
                    {...register(defectRowFieldPath(sectionKey, index, "defectQty"))}
                  />
                </td>
                <td className={cn("p-1", borderClass)}>
                  <ReadOnlyTotal
                    value={
                      row?.defectQty !== "" && row?.defectQty !== undefined
                        ? row.total
                        : ""
                    }
                  />
                </td>
              </tr>
            );
            })}
            <tr className="bg-gray-100 font-semibold dark:bg-gray-800">
              <td className={cn("p-1 text-right text-xs", borderClass)} colSpan={5}>
                Overall Total:
              </td>
              <td className={cn("p-1", borderClass)}>
                <ReadOnlyTotal value={overallTotal > 0 ? overallTotal : ""} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DefectLossReportForm({
  formId,
  formVersionId,
  fields,
  prefillValues,
  nurseNames = [],
  mode,
  submissionId,
  initialStatus,
  initialValuesByLabel,
  backHref,
  statusOverride,
}: DefectLossReportFormProps) {
  const {
    form,
    computedFgRows,
    computedIpRows,
    fgOverallTotal,
    ipOverallTotal,
    isSubmitting,
    isSuccess,
    isEditMode,
    isViewMode,
    prefillApplied,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
    shiftOptions,
    handlePasteIpRowsFromClipboard,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateSubmissionId,
    confirmSubmitAnother,
  } = useDefectLossReport({
    formId,
    formVersionId,
    fields,
    prefillValues,
    mode,
    submissionId,
    initialStatus,
    initialValuesByLabel,
    backHref,
    statusOverride,
  });

  const {
    register,
    control,
    formState: { errors },
  } = form;

  if (isSuccess && !isViewMode) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="h-16 w-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Submission Successful
        </h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The {DEFECT_LOSS_REPORT_FORM_NAME} has been saved to the system.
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
          formLabel={DEFECT_LOSS_REPORT_FORM_NAME}
          onSubmitAnother={confirmSubmitAnother}
        />
      ) : null}
      <div className="no-print sticky top-0 z-50 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          {DEFECT_LOSS_REPORT_FORM_NAME}
        </h1>
        <div className="flex gap-2">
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
            <Button type="submit" form="defect-loss-report-form" disabled={isSubmitting}>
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
        {prefillApplied ? (
          <div className="mx-auto mb-4 flex max-w-[1100px] items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              Some fields were pre-filled from today&apos;s Production Management Board
              submission. You can edit these values before submitting.
            </p>
          </div>
        ) : null}

        <form
          id="defect-loss-report-form"
          onSubmit={handleSubmit}
          className={cn(
            "mx-auto w-full max-w-[1100px] bg-white p-4 shadow-sm dark:bg-gray-900 print:max-w-none print:shadow-none",
            "papyrus-paper",
          )}
        >
          <fieldset
            disabled={isViewMode}
            className="min-w-0 border-0 p-0 disabled:opacity-100"
          >
          <datalist id="defect-codes">
            {DEFECT_CODES.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>

          {/* Header */}
          <table className={cn("mb-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("w-28 p-2 align-middle font-bold", borderClass)} rowSpan={2}>
                  <div className="text-center text-xs leading-tight">
                    STANLEY
                    <br />
                    SEP
                  </div>
                </td>
                <td
                  className={cn("p-2 text-center text-base font-bold uppercase", borderClass)}
                  rowSpan={2}
                >
                  {DEFECT_LOSS_REPORT_FORM_NAME}
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Control No.:</span>
                  <input className={cellInputClass} {...register("controlNo")} />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Date Prepared:</span>
                  <input type="date" className={cellInputClass} {...register("datePrepared")} />
                  <FieldError message={errors.datePrepared?.message} />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Part Name:</span>
                  <input className={cellInputClass} {...register("partName")} />
                  <FieldError message={errors.partName?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Model:</span>
                  <input className={cellInputClass} {...register("model")} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Production Date:</span>
                  <input type="date" className={cellInputClass} {...register("productionDate")} />
                  <FieldError message={errors.productionDate?.message} />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Part No.:</span>
                  <input className={cellInputClass} {...register("partNumber")} />
                  <FieldError message={errors.partNumber?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Line No.:</span>
                  <input className={cellInputClass} {...register("lineNo")} />
                  <FieldError message={errors.lineNo?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Shift:</span>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {shiftOptions.map((opt) => (
                      <label
                        key={opt.value}
                        className="inline-flex items-center gap-1.5 text-sm"
                      >
                        <input
                          type="radio"
                          value={opt.value}
                          className="size-3.5"
                          {...register("shift")}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                  <FieldError message={errors.shift?.message} />
                </td>
              </tr>
            </tbody>
          </table>

          {/* Defect code reference */}
          <DefectCodeReference />

          <SectionDivider title="Finished Goods" />
          <DefectTableSection
            title="I. Finished Goods"
            sectionKey="fgRows"
            rowCount={FG_ROWS}
            overallTotal={fgOverallTotal}
            computedRows={computedFgRows}
            register={register}
            control={control}
            defectCodeOptions={DEFECT_CODES}
          />

          <SectionDivider title="In-Process Parts" />
          <IpPartsCodeReference />
          <DefectTableSection
            title="II. In-Process Parts"
            sectionKey="ipRows"
            rowCount={IP_ROWS}
            overallTotal={ipOverallTotal}
            computedRows={computedIpRows}
            register={register}
            control={control}
            defectCodeOptions={IP_PARTS_DEFECT_CODES}
            headerAction={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="no-print"
                onClick={handlePasteIpRowsFromClipboard}
              >
                Paste from Excel
              </Button>
            }
          />

          <SectionDivider title="Sign-off" />
          {/* Sign-off */}
          <table className={cn("mt-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("w-1/3 p-2 align-top", borderClass)}>
                  <span className="text-xs font-medium">Prepared by:</span>
                  <Controller
                    control={control}
                    name="preparedBy"
                    render={({ field }) => (
                      <NameSelect
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        options={nurseNames}
                        className="mt-1 block w-full border-b border-gray-300 dark:border-gray-600"
                      />
                    )}
                  />
                  <span className="mt-2 block text-xs font-medium">Date:</span>
                  <input
                    type="date"
                    className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("preparedByDate")}
                  />
                </td>
                <td className={cn("w-1/3 p-2 align-top", borderClass)}>
                  <span className="text-xs font-medium">Checked by:</span>
                  <Controller
                    control={control}
                    name="checkedBy"
                    render={({ field }) => (
                      <NameSelect
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        options={nurseNames}
                        className="mt-1 block w-full border-b border-gray-300 dark:border-gray-600"
                      />
                    )}
                  />
                  <span className="mt-2 block text-xs font-medium">Date:</span>
                  <input
                    type="date"
                    className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("checkedByDate")}
                  />
                </td>
                <td className={cn("w-1/3 p-2 align-top", borderClass)}>
                  <span className="text-xs font-medium">Report Received by:</span>
                  <input
                    className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("reportReceivedBy")}
                  />
                  <span className="mt-2 block text-xs font-medium">Date:</span>
                  <input
                    type="date"
                    className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("reportReceivedByDate")}
                  />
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
