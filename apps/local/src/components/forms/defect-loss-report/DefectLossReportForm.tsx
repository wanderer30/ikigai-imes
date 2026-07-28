"use client";

import { useMemo, useRef } from "react";
import { DEFECT_CODES, FG_ROWS, IP_ROWS } from "@/lib/constants/defect-loss-report";
import { cn } from "@/lib/utils";
import {
  defectRowFieldPath,
  useDefectLossReport,
  type FormFieldRef,
} from "@/components/forms/defect-loss-report/useDefectLossReport";
import { SectionAnchor } from "@/components/forms/shared/SectionAnchor";
import { SectionTabs } from "@/components/forms/shared/SectionTabs";
import { useSectionTabs } from "@/components/forms/shared/useSectionTabs";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Info, Printer } from "lucide-react";

const DLR_TABS = [
  { id: "dlr-header", label: "Header" },
  { id: "dlr-finished", label: "Finished Goods" },
  { id: "dlr-inprocess", label: "In-Process Parts" },
  { id: "dlr-signoff", label: "Sign-off" },
] as const;

type DefectLossReportFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  prefillValues?: Record<string, string>;
};

const cellInputClass =
  "w-full min-w-0 border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-center text-sm font-medium text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border border-gray-300 dark:border-gray-600";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">{message}</p>;
}

function DefectTableSection({
  title,
  sectionKey,
  rowCount,
  overallTotal,
  register,
}: {
  title: string;
  sectionKey: "fgRows" | "ipRows";
  rowCount: number;
  overallTotal: number;
  register: ReturnType<typeof useDefectLossReport>["form"]["register"];
}) {
  return (
    <div className="mb-6">
      <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
        {title}
      </h3>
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
            {Array.from({ length: rowCount }, (_, index) => (
              <tr key={`${sectionKey}-${index}`}>
                <td className={cn("p-1 text-center text-xs", borderClass)}>{index + 1}</td>
                <td className={cn("p-1", borderClass)}>
                  <input
                    className={cellInputClass}
                    list="defect-codes"
                    {...register(defectRowFieldPath(sectionKey, index, "defectCodeName"))}
                  />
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
                  <input
                    type="number"
                    min={0}
                    className={cellInputClass}
                    {...register(defectRowFieldPath(sectionKey, index, "total"))}
                  />
                </td>
              </tr>
            ))}
            <tr className="bg-gray-100 font-semibold dark:bg-gray-800">
              <td className={cn("p-1 text-right text-xs", borderClass)} colSpan={5}>
                Overall Total:
              </td>
              <td className={cn("p-1", borderClass)}>
                <div className={readOnlyClass}>{overallTotal || ""}</div>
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
}: DefectLossReportFormProps) {
  const {
    form,
    fgOverallTotal,
    ipOverallTotal,
    isSubmitting,
    isSuccess,
    prefillApplied,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
    shiftOptions,
  } = useDefectLossReport({ formId, formVersionId, fields, prefillValues });

  const {
    register,
    formState: { errors },
  } = form;

  const scrollRef = useRef<HTMLDivElement>(null);
  const tabs = useMemo(() => [...DLR_TABS], []);
  const { activeTab, scrollToSection } = useSectionTabs(tabs, scrollRef);

  if (isSuccess) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="h-16 w-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Submission Successful
        </h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The Production Daily Defect Loss Report has been saved to the system.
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
      <div className="no-print sticky top-0 z-50 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Production Daily Defect Loss Report
        </h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={handleSaveDraft}>
            Save Draft
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
          <Button type="submit" form="defect-loss-report-form" disabled={isSubmitting}>
            {isSubmitting ? "Submitting..." : "Submit"}
          </Button>
        </div>
      </div>

      <SectionTabs tabs={tabs} activeTab={activeTab} onTabClick={scrollToSection} />

      <div
        ref={scrollRef}
        className="flex-1 overflow-auto bg-gray-50 p-4 dark:bg-gray-950 print:bg-white print:p-0"
      >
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
          <datalist id="defect-codes">
            {DEFECT_CODES.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>

          <SectionAnchor id="dlr-header" title="Header">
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
                  Production Daily Defect Loss Report
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Contract No.:</span>
                  <input className={cellInputClass} {...register("contractNo")} />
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
                <td className={cn("p-1 align-top", borderClass)} colSpan={2}>
                  <span className="text-xs font-medium">Part Name:</span>
                  <input className={cellInputClass} {...register("partName")} />
                  <FieldError message={errors.partName?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Model:</span>
                  <input className={cellInputClass} {...register("model")} />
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
                  <span className="text-xs font-medium">Production Date:</span>
                  <input type="date" className={cellInputClass} {...register("productionDate")} />
                  <FieldError message={errors.productionDate?.message} />
                </td>
              </tr>
              <tr>
                <td className={cn("p-2", borderClass)} colSpan={3}>
                  <span className="text-xs font-medium">Shift:</span>
                  <div className="mt-1 flex flex-wrap gap-4">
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
          <div className="mb-4 rounded bg-blue-50 p-3 text-xs text-gray-700 dark:bg-blue-950 dark:text-gray-300">
            <p className="mb-1 font-semibold">DEFECT CODE</p>
            <p>
              {DEFECT_CODES.slice(0, 8).join("  ·  ")}
            </p>
            <p className="mt-1">
              {DEFECT_CODES.slice(8).join("  ·  ")}
            </p>
            <p className="mt-2 italic">
              If reject type not listed, select OTH-Other and specify.
            </p>
          </div>
          </SectionAnchor>

          <SectionAnchor id="dlr-finished" title="Finished Goods">
          <DefectTableSection
            title="I. Finished Goods"
            sectionKey="fgRows"
            rowCount={FG_ROWS}
            overallTotal={fgOverallTotal}
            register={register}
          />
          </SectionAnchor>

          <SectionAnchor id="dlr-inprocess" title="In-Process Parts">
          <DefectTableSection
            title="II. In-Process Parts"
            sectionKey="ipRows"
            rowCount={IP_ROWS}
            overallTotal={ipOverallTotal}
            register={register}
          />
          </SectionAnchor>

          <SectionAnchor id="dlr-signoff" title="Sign-off">
          {/* Sign-off */}
          <table className={cn("mt-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("w-1/3 p-2 align-top", borderClass)}>
                  <span className="text-xs font-medium">Prepared by:</span>
                  <input
                    className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("preparedBy")}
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
                  <input
                    className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("checkedBy")}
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
          </SectionAnchor>
        </form>
      </div>
    </div>
  );
}
