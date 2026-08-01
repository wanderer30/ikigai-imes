"use client";

import {
  ASSEMBLY_PROCESSES,
  DEFECT_CATEGORIES,
  FOURM_ITEMS,
  FOURM_REMINDER_TEXT,
  PARTS_COUNT,
  SHIFTS,
  type YesNoValue,
} from "@/lib/constants/production-control-record-assembly";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  usePCRAssembly,
  type FormFieldRef,
} from "@/components/forms/production-control-record-assembly/usePCRAssembly";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { SectionDivider } from "@/components/forms/shared/SectionDivider";
import { CheckCircle2, Printer } from "lucide-react";

type PCRAssemblyFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  shiftPrefill?: PCRAssemblyShiftPrefill | null;
};

const cellInputClass =
  "w-full border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-sm font-medium text-center text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const multilineClass = cn(
  cellInputClass,
  "w-full resize-none rounded border border-gray-200 p-2 dark:border-gray-700",
);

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

export function PCRAssemblyForm({
  formId,
  formVersionId,
  fields,
  shiftPrefill,
}: PCRAssemblyFormProps) {
  const {
    form,
    dayTotals,
    displayNumber,
    defectCategoryTotals,
    showConcessionDetails,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  } = usePCRAssembly({ formId, formVersionId, fields, shiftPrefill });

  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = form;

  if (isSuccess) {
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
      <div className="no-print sticky top-0 z-50 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Production Control Record (Assembly)
        </h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={handleSaveDraft}>
            Save Draft
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" />
            Print
          </Button>
          <Button type="submit" form="pcr-assembly-form" disabled={isSubmitting}>
            {isSubmitting ? "Submitting..." : "Submit"}
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 p-4 dark:bg-gray-950 print:bg-white print:p-0">
        <form
          id="pcr-assembly-form"
          onSubmit={handleSubmit}
          className={cn(
            "pcr-assembly-print mx-auto max-w-[1200px] border bg-white shadow-sm print:max-w-none print:border-0 print:shadow-none dark:bg-gray-900",
            borderClass,
          )}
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

            <div className={cn("grid grid-cols-12 border-b text-sm", borderClass)}>
              <div className={cn("col-span-3 border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">M.O. No.</label>
                <input className={cellInputClass} {...register("moNo")} />
              </div>
              <div className={cn("col-span-3 border-r p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Creation Date</label>
                <input type="date" className={cellInputClass} {...register("creationDate")} />
              </div>
              <div className={cn("col-span-6 p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Production Instruction</label>
                <textarea
                  rows={2}
                  className={cn(cellInputClass, "resize-none")}
                  {...register("productionInstruction")}
                />
              </div>

              <div className={cn("col-span-3 border-r border-t p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Production Date</label>
                <input type="date" className={cellInputClass} {...register("productionDate")} />
                <FieldError message={errors.productionDate?.message} />
              </div>
              <div className={cn("col-span-3 border-r border-t p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Production Plan Qty</label>
                <input
                  type="number"
                  min={0}
                  className={cellInputClass}
                  {...register("productionPlanQuantity")}
                />
              </div>
              <div className={cn("col-span-3 border-r border-t p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Part Name</label>
                <input className={cellInputClass} {...register("partName")} />
                <FieldError message={errors.partName?.message} />
              </div>
              <div className={cn("col-span-3 border-t p-2", borderClass)}>
                <label className="mb-0.5 block text-xs font-semibold">Part Number</label>
                <input className={cellInputClass} {...register("partNumber")} />
                <FieldError message={errors.partNumber?.message} />
              </div>
            </div>

            <SectionDivider title="Production Results" />
            <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
              PRODUCTION RESULTS
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className={cn(thClass, "min-w-[72px]")}>Shift</th>
                    <th className={thClass}>Comp. Qty</th>
                    <th className={thClass}>Defect Qty</th>
                    <th className={thClass}>Start Time</th>
                    <th className={thClass}>End Time</th>
                    <th className={thClass}>Workers</th>
                    {ASSEMBLY_PROCESSES.map((name, i) => (
                      <th key={name} className={cn(thClass, "min-w-[72px]")}>
                        Process {i + 1}
                        <span className="block font-normal text-[10px]">{name}</span>
                      </th>
                    ))}
                    <th className={thClass}>Prod. Inspector</th>
                    <th className={thClass}>Line Nurse</th>
                    <th className={thClass}>Break (min)</th>
                  </tr>
                </thead>
                <tbody>
                  {SHIFTS.map((shiftLabel, shiftIndex) => (
                    <tr key={shiftLabel}>
                      <td className={cn(tdClass, "text-xs font-medium")}>{shiftLabel}</td>
                      <td className={tdClass}>
                        <input
                          type="number"
                          min={0}
                          className={cn(cellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.completedQuantity`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="number"
                          min={0}
                          className={cn(cellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.defectQuantity`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="datetime-local"
                          className={cn(cellInputClass, "text-center text-xs")}
                          {...register(`productionShifts.${shiftIndex}.startTime`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="datetime-local"
                          className={cn(cellInputClass, "text-center text-xs")}
                          {...register(`productionShifts.${shiftIndex}.endTime`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="number"
                          min={0}
                          className={cn(cellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.numberOfWorkers`)}
                        />
                      </td>
                      {ASSEMBLY_PROCESSES.map((_, processIndex) => (
                        <td key={processIndex} className={tdClass}>
                          <input
                            type="number"
                            min={0}
                            className={cn(cellInputClass, "text-center")}
                            {...register(
                              `productionShifts.${shiftIndex}.processQuantities.${processIndex}`,
                            )}
                          />
                        </td>
                      ))}
                      <td className={tdClass}>
                        <input
                          className={cn(cellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.productionInspector`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cn(cellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.lineNurse`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="number"
                          min={0}
                          className={cn(cellInputClass, "text-center")}
                          {...register(`productionShifts.${shiftIndex}.breakTimeMinutes`)}
                        />
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-gray-100 font-semibold dark:bg-gray-800">
                    <td className={cn(tdClass, "text-center text-xs")}>Day Summary</td>
                    <td className={tdClass}>
                      <input
                        className={readOnlyClass}
                        readOnly
                        tabIndex={-1}
                        value={displayNumber(dayTotals.totalCompleted)}
                      />
                    </td>
                    <td className={tdClass}>
                      <input
                        className={readOnlyClass}
                        readOnly
                        tabIndex={-1}
                        value={displayNumber(dayTotals.totalDefect)}
                      />
                    </td>
                    <td className={tdClass}>
                      <input
                        type="datetime-local"
                        className={cn(cellInputClass, "text-center text-xs")}
                        {...register("daySummary.startTimeDay")}
                      />
                    </td>
                    <td className={tdClass}>
                      <input
                        type="datetime-local"
                        className={cn(cellInputClass, "text-center text-xs")}
                        {...register("daySummary.endTimeDay")}
                      />
                    </td>
                    <td className={tdClass} colSpan={ASSEMBLY_PROCESSES.length + 4} />
                  </tr>
                </tbody>
              </table>
            </div>

            <SectionDivider title="In-Process Defects" />
            <p className={cn("border-b px-3 py-1 text-xs font-bold", borderClass)}>
              QUANTITY OF IN-PROCESS DEFECTS
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className={cn(thClass, "min-w-[220px]")}>Category</th>
                    <th className={thClass}>Shift 1</th>
                    <th className={thClass}>Shift 2</th>
                    <th className={thClass}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {DEFECT_CATEGORIES.map((category, index) => (
                    <tr key={category}>
                      <td className={cn(tdClass, "text-xs")}>{category}</td>
                      {(["shift1", "shift2"] as const).map((shiftKey) => (
                        <td key={shiftKey} className={tdClass}>
                          <input
                            type="number"
                            min={0}
                            className={cn(cellInputClass, "text-center")}
                            {...register(`defectCategories.${index}.${shiftKey}`)}
                          />
                        </td>
                      ))}
                      <td className={tdClass}>
                        <input
                          className={readOnlyClass}
                          readOnly
                          tabIndex={-1}
                          value={displayNumber(defectCategoryTotals[index]?.total ?? 0)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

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
                      First Article Content (when 4M Change)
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

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className={cn(thClass, "w-10")}>No.</th>
                    <th className={thClass}>Part Name</th>
                    <th className={thClass}>Part Number</th>
                    <th className={thClass}>Qty</th>
                    <th className={thClass}>Loss Qty</th>
                    <th className={thClass}>Supplier</th>
                    <th className={thClass}>Start Lot</th>
                    <th className={thClass}>Middle Lot</th>
                    <th className={thClass}>End Lot</th>
                    <th className={cn(thClass, "min-w-[120px]")}>Regarding Marking</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: PARTS_COUNT }, (_, index) => (
                    <tr key={index}>
                      <td className={cn(tdClass, "text-center font-medium")}>{index + 1}</td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.partName`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.partNumber`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="number"
                          min={0}
                          className={cn(cellInputClass, "text-center")}
                          {...register(`parts.${index}.quantity`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          type="number"
                          min={0}
                          className={cn(cellInputClass, "text-center")}
                          {...register(`parts.${index}.lossQuantity`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.supplier`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.startLotNo`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.middleLotNo`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.endLotNo`)}
                        />
                      </td>
                      <td className={tdClass}>
                        <input
                          className={cellInputClass}
                          {...register(`parts.${index}.regardingMarking`)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
