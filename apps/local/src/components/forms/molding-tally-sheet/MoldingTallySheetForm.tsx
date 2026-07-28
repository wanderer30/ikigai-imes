"use client";

import { useMemo, useRef } from "react";
import { DEFECT_LABELS } from "@/lib/constants/molding-tally-sheet";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  useMoldingTallySheet,
  type FormFieldRef,
} from "@/components/forms/molding-tally-sheet/useMoldingTallySheet";
import { SectionAnchor } from "@/components/forms/shared/SectionAnchor";
import { SectionTabs } from "@/components/forms/shared/SectionTabs";
import { useSectionTabs } from "@/components/forms/shared/useSectionTabs";
import { CheckCircle2, Printer } from "lucide-react";

const MTS_TABS = [
  { id: "mts-header", label: "Header" },
  { id: "mts-defects", label: "Defects" },
  { id: "mts-summary", label: "Summary" },
  { id: "mts-signoff", label: "Sign-off" },
] as const;

type MoldingTallySheetFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
};

const cellInputClass =
  "w-full border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-sm font-medium text-center text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border-gray-300 dark:border-gray-600";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">{message}</p>;
}

export function MoldingTallySheetForm({
  formId,
  formVersionId,
  fields,
}: MoldingTallySheetFormProps) {
  const {
    form,
    defectTotals,
    grandTotalNG,
    totalPartsProduced,
    yieldPercent,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  } = useMoldingTallySheet({ formId, formVersionId, fields });

  const {
    register,
    formState: { errors },
  } = form;

  const scrollRef = useRef<HTMLDivElement>(null);
  const tabs = useMemo(() => [...MTS_TABS], []);
  const { activeTab, scrollToSection } = useSectionTabs(tabs, scrollRef);

  if (isSuccess) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="h-16 w-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Submission Successful</h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The Molding Tally Sheet has been saved to the system.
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
      {/* Sticky action bar */}
      <div className="no-print sticky top-0 z-50 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Molding Tally Sheet</h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={handleSaveDraft}>
            Save Draft
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
          <Button
            type="submit"
            form="molding-tally-form"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Submitting..." : "Submit"}
          </Button>
        </div>
      </div>

      <SectionTabs tabs={tabs} activeTab={activeTab} onTabClick={scrollToSection} />

      <div
        ref={scrollRef}
        className="flex-1 overflow-auto bg-gray-50 p-4 dark:bg-gray-950 print:bg-white print:p-0"
      >
        <form
          id="molding-tally-form"
          onSubmit={handleSubmit}
          className={cn(
            "molding-tally-print mx-auto max-w-[1100px] border bg-white shadow-sm print:max-w-none print:border-0 print:shadow-none dark:bg-gray-900",
            borderClass,
          )}
        >
          <SectionAnchor id="mts-header" title="Header">
          <div className={cn("border-b px-4 py-3 text-center dark:bg-gray-900", borderClass)}>
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-300 tracking-wide text-gray-900 dark:text-gray-100">
              MOLDING TALLY SHEET
            </h2>
          </div>

          {/* Header grid */}
          <div className="grid grid-cols-4 border-b border-gray-300 dark:border-gray-600 text-sm">
            {/* Column 1 */}
            <div className="border-r border-gray-300 dark:border-gray-600">
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Date &amp; Shift</label>
                <input className={cellInputClass} {...register("dateShift")} placeholder="06-19-2U, 2nd Shift" />
                <FieldError message={errors.dateShift?.message} />
              </div>
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">L.D. No.</label>
                <input className={cellInputClass} {...register("ldNo")} />
              </div>
              <div className="p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Machine No.</label>
                <input className={cellInputClass} {...register("machineNo")} />
                <FieldError message={errors.machineNo?.message} />
              </div>
            </div>

            {/* Column 2 */}
            <div className="border-r border-gray-300 dark:border-gray-600">
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Model Name</label>
                <input className={cellInputClass} {...register("modelName")} />
                <FieldError message={errors.modelName?.message} />
              </div>
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Part Number</label>
                <input className={cellInputClass} {...register("partNumber")} />
                <FieldError message={errors.partNumber?.message} />
              </div>
              <div className="p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Part Name</label>
                <input className={cellInputClass} {...register("partName")} />
                <FieldError message={errors.partName?.message} />
              </div>
            </div>

            {/* Column 3 */}
            <div className="border-r border-gray-300 dark:border-gray-600">
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Start Time</label>
                <input className={cellInputClass} {...register("startTime")} placeholder="5:30" />
                <FieldError message={errors.startTime?.message} />
              </div>
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">End Time</label>
                <input className={cellInputClass} {...register("endTime")} placeholder="6:00" />
                <FieldError message={errors.endTime?.message} />
              </div>
              <div className="p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">% Yield</label>
                <input
                  className={readOnlyClass}
                  readOnly
                  value={totalPartsProduced > 0 ? `${yieldPercent}%` : "—"}
                  tabIndex={-1}
                />
              </div>
            </div>

            {/* Column 4 */}
            <div>
              <div className="border-b border-gray-300 dark:border-gray-600 p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Machine Start Count</label>
                <input
                  type="number"
                  min={0}
                  className={cellInputClass}
                  {...register("machineStartCount")}
                />
              </div>
              <div className="p-2">
                <label className="mb-0.5 block text-xs font-semibold text-gray-900 dark:text-gray-300">Machine End Count</label>
                <input
                  type="number"
                  min={0}
                  className={cellInputClass}
                  {...register("machineEndCount")}
                />
              </div>
            </div>
          </div>

          {/* Total Good Parts */}
          <div className="flex items-center gap-3 border-b border-gray-300 dark:border-gray-600 px-4 py-3">
            <span className="text-sm font-bold text-gray-900 dark:text-gray-300">TOTAL GOOD PARTS (PCS):</span>
            <input
              type="number"
              min={0}
              className="w-40 border border-gray-300 dark:border-gray-600 px-2 py-1 text-lg font-semibold outline-none focus:border-gray-500"
              {...register("totalGoodParts")}
            />
            <FieldError message={errors.totalGoodParts?.message} />
          </div>
          </SectionAnchor>

          <SectionAnchor id="mts-defects" title="In-Process Defects">
          {/* Defects table */}
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-900">
                <th
                  className="w-[28%] border border-gray-300 dark:border-gray-600 p-2 text-left font-bold text-gray-900 dark:text-gray-300"
                  rowSpan={2}
                >
                  DEFECTS
                </th>
                <th
                  className="border border-gray-300 dark:border-gray-600 p-2 text-center font-bold text-gray-900 dark:text-gray-300"
                  colSpan={3}
                >
                  IN-PROCESS NO GOOD (NG)
                </th>
                <th
                  className="w-[12%] border border-gray-300 dark:border-gray-600 p-2 text-center font-bold text-gray-900 dark:text-gray-300"
                  rowSpan={2}
                >
                  Total NG
                </th>
              </tr>
              <tr className="bg-gray-50 dark:bg-gray-900">
                <th className="border border-gray-300 dark:border-gray-600 p-1 text-center">
                  <input
                    className="w-full border-none bg-transparent text-center text-xs font-semibold text-gray-900 dark:text-gray-300 outline-none"
                    {...register("periodHeaders.0")}
                  />
                </th>
                <th className="border border-gray-300 dark:border-gray-600 p-1 text-center">
                  <input
                    className="w-full border-none bg-transparent text-center text-xs font-semibold text-gray-900 dark:text-gray-300 outline-none"
                    {...register("periodHeaders.1")}
                  />
                </th>
                <th className="border border-gray-300 dark:border-gray-600 p-1 text-center">
                  <input
                    className="w-full border-none bg-transparent text-center text-xs font-semibold text-gray-900 dark:text-gray-300 outline-none"
                    {...register("periodHeaders.2")}
                  />
                </th>
              </tr>
            </thead>
            <tbody>
              {DEFECT_LABELS.map((label, index) => (
                <tr key={label}>
                  <td className="border border-gray-300 dark:border-gray-600 p-1 pl-2">
                    <span className="text-xs">
                      {index + 1}. {label}
                    </span>
                  </td>
                  {(["period1", "period2", "period3"] as const).map((period) => (
                    <td key={period} className="border border-gray-300 dark:border-gray-600 p-1">
                      <input
                        type="number"
                        min={0}
                        className={cn(cellInputClass, "text-center")}
                        {...register(`defects.${label}.${period}`)}
                      />
                    </td>
                  ))}
                  <td className="border border-gray-300 dark:border-gray-600 p-1">
                    <input
                      className={readOnlyClass}
                      readOnly
                      value={defectTotals[label] ?? 0}
                      tabIndex={-1}
                    />
                  </td>
                </tr>
              ))}
              <tr className="bg-gray-50 font-bold text-gray-900 dark:bg-gray-900 dark:text-gray-100">
                <td className="border border-gray-300 dark:border-gray-600 p-2" colSpan={4}>
                  TOTAL NO GOOD PARTS (PCS)
                </td>
                <td className="border border-gray-300 dark:border-gray-600 p-2">
                  <input
                    className={readOnlyClass}
                    readOnly
                    value={grandTotalNG}
                    tabIndex={-1}
                  />
                </td>
              </tr>
            </tbody>
          </table>
          </SectionAnchor>

          <SectionAnchor id="mts-summary" title="Summary">
          {/* Summary rows */}
          <div className="space-y-0 border-t border-gray-300 dark:border-gray-600 text-sm">
            <div className="flex items-center gap-3 border-b border-gray-300 dark:border-gray-600 px-4 py-2">
              <span className="min-w-[280px] font-semibold">TOTAL NO GOOD PARTS (PCS):</span>
              <input className={readOnlyClass + " max-w-[120px]"} readOnly value={grandTotalNG} tabIndex={-1} />
            </div>
            <div className="flex items-center gap-3 border-b border-gray-300 dark:border-gray-600 px-4 py-2">
              <span className="min-w-[280px] font-semibold">TOTAL PARTS PRODUCED (PCS):</span>
              <input
                className={readOnlyClass + " max-w-[120px]"}
                readOnly
                value={totalPartsProduced}
                tabIndex={-1}
              />
            </div>
            <div className="flex items-center gap-3 border-b border-gray-300 dark:border-gray-600 px-4 py-2">
              <span className="min-w-[280px] font-semibold">TOTAL START-UP REJECTS (PCS):</span>
              <input
                type="number"
                min={0}
                className="max-w-[120px] border border-gray-300 dark:border-gray-600 px-2 py-1 outline-none focus:border-gray-500"
                {...register("totalStartupRejects")}
              />
            </div>
            <div className="flex items-center gap-3 border-b border-gray-300 dark:border-gray-600 px-4 py-2">
              <span className="min-w-[280px] font-semibold">% YIELD:</span>
              <input
                className={readOnlyClass + " max-w-[120px]"}
                readOnly
                value={totalPartsProduced > 0 ? `${yieldPercent}%` : "—"}
                tabIndex={-1}
              />
            </div>
          </div>
          </SectionAnchor>

          <SectionAnchor id="mts-signoff" title="Sign-off & Wastage">
          {/* Sign-off row */}
          <div className="grid grid-cols-3 gap-4 border-b border-gray-300 dark:border-gray-600 px-4 py-3 text-sm">
            <div>
              <label className="mb-1 block text-xs font-bold text-gray-900 dark:text-gray-300 text-gray-900 dark:text-gray-300">OPERATOR NAME:</label>
              <input className="w-full border-b border-gray-400 bg-transparent outline-none" {...register("operatorName")} />
              <FieldError message={errors.operatorName?.message} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-gray-900 dark:text-gray-300 text-gray-900 dark:text-gray-300">CHECKED BY (TECHNICIAN):</label>
              <input className="w-full border-b border-gray-400 bg-transparent outline-none" {...register("checkedBy")} />
              <FieldError message={errors.checkedBy?.message} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-gray-900 dark:text-gray-300 text-gray-900 dark:text-gray-300">APPROVED BY:</label>
              <input className="w-full border-b border-gray-400 bg-transparent outline-none" {...register("approvedBy")} />
            </div>
          </div>

          {/* Wastage + Remarks */}
          <div className="grid grid-cols-2 border-b border-gray-300 dark:border-gray-600 text-sm">
            <div className="border-r border-gray-300 dark:border-gray-600 p-3">
              <p className="mb-2 font-bold text-gray-900 dark:text-gray-300">WASTAGE DETAILS</p>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-900 dark:text-gray-300">Total Purge (kg):</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="flex-1 border-b border-gray-400 bg-transparent outline-none"
                  {...register("totalPurge")}
                />
              </div>
            </div>
            <div className="p-3">
              <label className="mb-1 block font-bold text-gray-900 dark:text-gray-300">Additional Remarks:</label>
              <textarea
                rows={3}
                className="w-full resize-none border border-gray-300 dark:border-gray-600 p-2 text-sm outline-none focus:border-gray-500"
                {...register("additionalRemarks")}
              />
            </div>
          </div>
          </SectionAnchor>
        </form>
      </div>
    </div>
  );
}
