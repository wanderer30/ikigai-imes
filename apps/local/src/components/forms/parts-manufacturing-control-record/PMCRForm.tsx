"use client";

import { useMemo, useRef } from "react";
import {
  FOURM_ITEMS,
  MATERIAL_FIELD_KEYS,
  type ShiftFieldKey,
  type YesNoValue,
} from "@/lib/constants/parts-manufacturing-control-record";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { usePMCR, type FormFieldRef } from "@/components/forms/parts-manufacturing-control-record/usePMCR";
import { SectionAnchor } from "@/components/forms/shared/SectionAnchor";
import { SectionTabs } from "@/components/forms/shared/SectionTabs";
import { useSectionTabs } from "@/components/forms/shared/useSectionTabs";
import { CheckCircle2, Printer } from "lucide-react";

const PMCR_TABS = [
  { id: "pmcr-header", label: "Header" },
  { id: "pmcr-production", label: "Production Results" },
  { id: "pmcr-traceability", label: "Traceability" },
  { id: "pmcr-4m", label: "4M Changes" },
  { id: "pmcr-signoff", label: "Sign-off" },
] as const;

type PMCRFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
};

const cellInputClass =
  "w-full border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-sm font-medium text-center text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border-gray-300 dark:border-gray-600";

const thClass = cn(
  "border border-gray-300 p-1 text-xs font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-300",
);

const tdClass = cn("border border-gray-300 p-1 dark:border-gray-600");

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

const SHIFT_NUMBER_FIELDS: ShiftFieldKey[] = [
  "setupTime",
  "lossTime",
  "breakTime",
  "shotsCount",
  "okQuantity",
  "defectQuantity",
  "moldingTempStart",
  "moldingTempEnd",
  "standardMoldingTemp",
];

export function PMCRForm({ formId, formVersionId, fields }: PMCRFormProps) {
  const {
    form,
    shiftSummaries,
    grandTotals,
    showConcessionDetails,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  } = usePMCR({ formId, formVersionId, fields });

  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = form;

  const scrollRef = useRef<HTMLDivElement>(null);
  const tabs = useMemo(() => [...PMCR_TABS], []);
  const { activeTab, scrollToSection } = useSectionTabs(tabs, scrollRef);

  if (isSuccess) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="size-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Submission Successful
        </h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The Parts Manufacturing Control Record has been saved to the system.
        </p>
        <div className="no-print flex gap-3">
          <Button onClick={resetForAnother}>
            Submit Another
          </Button>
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
      <div className="no-print sticky top-0 z-50 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Parts Manufacturing Control Record
        </h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={handleSaveDraft}>
            Save Draft
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" />
            Print
          </Button>
          <Button
            type="submit"
            form="pmcr-form"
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
          id="pmcr-form"
          onSubmit={handleSubmit}
          className={cn(
            "pmcr-print mx-auto max-w-[1100px] border bg-white shadow-sm print:max-w-none print:border-0 print:shadow-none dark:bg-gray-900",
            borderClass,
          )}
        >
          <SectionAnchor id="pmcr-header" title="Header">
          {/* Title */}
          <div className={cn("flex items-start justify-between border-b px-4 py-2", borderClass)}>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              <p className="font-semibold text-gray-700 dark:text-gray-300">STANLEY</p>
              <p className="text-[10px]">Company name placeholder</p>
            </div>
            <div className="flex-1 px-4 text-center">
              <h2 className="text-base font-bold tracking-wide text-gray-900 dark:text-gray-100">
                PARTS MANUFACTURING CONTROL RECORD (MOLDING)
              </h2>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Page 1</p>
          </div>

          {/* Header grid */}
          <div className={cn("grid grid-cols-12 border-b text-sm", borderClass)}>
            <div className={cn("col-span-3 border-r p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">M.O. No.</label>
              <input className={cellInputClass} {...register("moNo")} />
            </div>
            <div className={cn("col-span-3 border-r p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Production Date</label>
              <input type="date" className={cellInputClass} {...register("productionDate")} />
              <FieldError message={errors.productionDate?.message} />
            </div>
            <div className={cn("col-span-3 border-r p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Production Planner</label>
              <input className={cellInputClass} {...register("productionPlanner")} />
            </div>
            <div className="col-span-3 p-2">
              <label className="mb-0.5 block text-xs font-semibold">Supervisor</label>
              <input className={cellInputClass} {...register("supervisor")} />
            </div>

            <div className={cn("col-span-6 border-r border-t p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Production Instruction</label>
              <textarea
                rows={2}
                className={cn(cellInputClass, "resize-none")}
                {...register("productionInstruction")}
              />
            </div>
            <div className={cn("col-span-6 border-t p-2", borderClass)} />

            <div className={cn("col-span-3 border-r border-t p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Date Prepared</label>
              <input type="date" className={cellInputClass} {...register("datePrepared")} />
            </div>
            <div className={cn("col-span-3 border-r border-t p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Part Name</label>
              <input className={cellInputClass} {...register("partName")} />
              <FieldError message={errors.partName?.message} />
            </div>
            <div className={cn("col-span-3 border-r border-t p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Part Number</label>
              <input className={cellInputClass} {...register("partNumber")} />
              <FieldError message={errors.partNumber?.message} />
            </div>
            <div className={cn("col-span-3 border-t p-2", borderClass)}>
              <label className="mb-0.5 block text-xs font-semibold">Production Quantity</label>
              <input type="number" min={0} className={cellInputClass} {...register("productionQuantity")} />
            </div>
          </div>

          </SectionAnchor>

          <SectionAnchor id="pmcr-production" title="Production Results">
          {/* Production Results table */}
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-900">
                <th className={cn(thClass, "w-12")} rowSpan={2}>
                  Shift
                </th>
                <th className={cn(thClass, "text-center")} colSpan={2}>
                  Worker&apos;s Name
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  Start Time
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  End Time
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  Setup (min)
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  Loss (min)
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  Break (min)
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  Shots Count
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  OK Qty
                </th>
                <th className={cn(thClass)} rowSpan={2}>
                  Defect Qty
                </th>
                <th className={cn(thClass, "text-center")} colSpan={3}>
                  Molding Temperature
                </th>
              </tr>
              <tr className="bg-gray-50 dark:bg-gray-900">
                <th className={cn(thClass, "text-center")}>Prod. Op.</th>
                <th className={cn(thClass, "text-center")}>Tech.</th>
                <th className={cn(thClass, "text-center")}>Start °C</th>
                <th className={cn(thClass, "text-center")}>End °C</th>
                <th className={cn(thClass, "text-center")}>Standard °C</th>
              </tr>
            </thead>
            <tbody>
              {([0, 1, 2] as const).map((shiftIndex) => (
                <tr key={shiftIndex}>
                  <td className={cn(tdClass, "text-center font-semibold")}>{shiftIndex + 1}</td>
                  <td className={tdClass}>
                    <input
                      className={cn(cellInputClass, "text-center")}
                      {...register(`shifts.${shiftIndex}.productionOperator`)}
                    />
                  </td>
                  <td className={tdClass}>
                    <input
                      className={cn(cellInputClass, "text-center")}
                      {...register(`shifts.${shiftIndex}.technician`)}
                    />
                  </td>
                  <td className={tdClass}>
                    <input
                      className={cn(cellInputClass, "text-center")}
                      {...register(`shifts.${shiftIndex}.startTime`)}
                    />
                  </td>
                  <td className={tdClass}>
                    <input
                      className={cn(cellInputClass, "text-center")}
                      {...register(`shifts.${shiftIndex}.endTime`)}
                    />
                  </td>
                  {SHIFT_NUMBER_FIELDS.map((key) => (
                    <td key={key} className={tdClass}>
                      <input
                        type="number"
                        min={0}
                        step={key.includes("Temp") ? "0.1" : "1"}
                        className={cn(cellInputClass, "text-center")}
                        {...register(`shifts.${shiftIndex}.${key}`)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-gray-50 font-semibold dark:bg-gray-900">
                <td className={cn(tdClass, "text-center")} colSpan={8}>
                  TOTAL
                </td>
                <td className={tdClass}>
                  <input className={readOnlyClass} readOnly value={grandTotals.shots} tabIndex={-1} />
                </td>
                <td className={tdClass}>
                  <input className={readOnlyClass} readOnly value={grandTotals.ok} tabIndex={-1} />
                </td>
                <td className={tdClass}>
                  <input className={readOnlyClass} readOnly value={grandTotals.defect} tabIndex={-1} />
                </td>
                <td className={tdClass} colSpan={3} />
              </tr>
            </tbody>
          </table>

          {/* Per-shift summary (display only) */}
          <div className={cn("grid grid-cols-3 gap-0 border-b text-xs", borderClass)}>
            {shiftSummaries.map((summary, i) => (
              <div
                key={i}
                className={cn("border-r p-2 last:border-r-0", borderClass, "text-gray-600 dark:text-gray-400")}
              >
                Shift {i + 1}: OK {summary.ok} + Defect {summary.defect} = {summary.total}
              </div>
            ))}
          </div>

          </SectionAnchor>

          <SectionAnchor id="pmcr-traceability" title="Traceability">
          {/* Condition / Traceability */}
          <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
            CONDITION / TRACEABILITY
          </p>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-900">
                <th className={cn(thClass, "w-10")}>No.</th>
                <th className={thClass}>Material Name</th>
                <th className={thClass}>Start Lot No.</th>
                <th className={thClass}>End Lot No.</th>
                <th className={thClass}>Molding Weight (g)</th>
                <th className={thClass}>Standard Molding Wt (g)</th>
              </tr>
            </thead>
            <tbody>
              {([0, 1, 2] as const).map((materialIndex) => (
                <tr key={materialIndex}>
                  <td className={cn(tdClass, "text-center font-semibold")}>{materialIndex + 1}</td>
                  {MATERIAL_FIELD_KEYS.map((key) => (
                    <td key={key} className={tdClass}>
                      <input
                        type={key.includes("Weight") ? "number" : "text"}
                        min={key.includes("Weight") ? 0 : undefined}
                        step={key.includes("Weight") ? "0.01" : undefined}
                        className={cellInputClass}
                        {...register(`materials.${materialIndex}.${key}`)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          </SectionAnchor>

          <SectionAnchor id="pmcr-4m" title="4M Changes">
          {/* 4M + Concessions */}
          <div className={cn("grid grid-cols-2 border-t", borderClass)}>
            <div className={cn("border-r", borderClass)}>
              <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>4M Changes</p>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className={cn(thClass)}>Item</th>
                    <th className={cn(thClass, "text-center")}>Shift 1</th>
                    <th className={cn(thClass, "text-center")}>Shift 2</th>
                    <th className={cn(thClass, "text-center")}>Shift 3</th>
                  </tr>
                </thead>
                <tbody>
                  {FOURM_ITEMS.map((item) => (
                    <tr key={item}>
                      <td className={cn(tdClass, "font-semibold")}>{item}</td>
                      {(["shift1", "shift2", "shift3"] as const).map((shiftKey) => (
                        <td key={shiftKey} className={tdClass}>
                          <YesNoRadio
                            name={`fourM-${item}-${shiftKey}`}
                            value={watch(`fourM.${item}.${shiftKey}`) ?? ""}
                            onChange={(val) => setValue(`fourM.${item}.${shiftKey}`, val)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-3 py-2 text-[10px] text-gray-500 dark:text-gray-400">
                *If YES, issue 4M change sheet
              </p>
            </div>

            <div>
              <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
                Description of Concessions
              </p>
              <div className="space-y-3 p-3">
                <YesNoRadio
                  name="descriptionOfConcessions"
                  value={watch("descriptionOfConcessions") ?? ""}
                  onChange={(val) => {
                    if (val === "Yes" || val === "No") {
                      setValue("descriptionOfConcessions", val, { shouldValidate: true });
                    }
                  }}
                />
                <FieldError message={errors.descriptionOfConcessions?.message} />

                {showConcessionDetails ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Concession Details</label>
                    <textarea
                      rows={4}
                      className="w-full resize-none border border-gray-300 p-2 text-sm outline-none focus:border-gray-500 dark:border-gray-600 dark:bg-gray-900"
                      {...register("concessionDetails")}
                    />
                  </div>
                ) : null}

                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    First Article Content (when 4M Change)
                  </label>
                  <YesNoRadio
                    name="firstArticleContent"
                    value={watch("firstArticleContent") ?? ""}
                    onChange={(val) => setValue("firstArticleContent", val)}
                  />
                </div>
              </div>
            </div>
          </div>

          </SectionAnchor>

          <SectionAnchor id="pmcr-signoff" title="Sign-off">
          {/* Sign-off */}
          <div className={cn("grid grid-cols-2 border-t text-sm", borderClass)}>
            <div className={cn("border-r p-3", borderClass)}>
              <label className="mb-1 block text-xs font-bold">
                CONFIRMED BY (SUPERVISOR):
              </label>
              <input
                className="w-full border-b border-gray-400 bg-transparent outline-none"
                {...register("confirmedBy")}
              />
            </div>
            <div className="p-3">
              <label className="mb-1 block text-xs font-bold">APPROVED BY (MANAGER):</label>
              <input
                className="w-full border-b border-gray-400 bg-transparent outline-none"
                {...register("approvedBy")}
              />
            </div>
          </div>
          </SectionAnchor>
        </form>
      </div>
    </div>
  );
}
