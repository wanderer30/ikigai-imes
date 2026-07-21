"use client";

import { HOUR_SLOTS } from "@/lib/constants/management-board";
import { cn } from "@/lib/utils";
import {
  differenceClass,
  slotFieldPath,
  useManagementBoard,
  type FormFieldRef,
} from "@/components/forms/management-board/useManagementBoard";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Printer } from "lucide-react";

type ManagementBoardFormProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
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

function ReadOnlyValue({
  value,
  diff,
}: {
  value: number | "" | undefined;
  diff?: boolean;
}) {
  const display = value === "" || value === undefined ? "" : String(value);
  return (
    <div
      className={cn(
        readOnlyClass,
        diff ? differenceClass(value) : undefined,
      )}
    >
      {display}
    </div>
  );
}

export function ManagementBoardForm({
  formId,
  formVersionId,
  fields,
}: ManagementBoardFormProps) {
  const {
    form,
    computedSlots,
    grandTotals,
    isSubmitting,
    isSuccess,
    handleSubmit,
    handleSaveDraft,
    resetForAnother,
  } = useManagementBoard({ formId, formVersionId, fields });

  const {
    register,
    formState: { errors },
  } = form;

  if (isSuccess) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <CheckCircle2 className="h-16 w-16 text-primary" />
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Submission Successful
        </h2>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          The Parts Manufacturing Management Board has been saved to the system.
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
      <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Parts Manufacturing Management Board
        </h1>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={handleSaveDraft}>
            Save Draft
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
          <Button type="submit" form="management-board-form" disabled={isSubmitting}>
            {isSubmitting ? "Submitting..." : "Submit"}
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 p-4 dark:bg-gray-950 print:bg-white print:p-0">
        <form
          id="management-board-form"
          onSubmit={handleSubmit}
          className={cn(
            "mx-auto w-full max-w-[1200px] bg-white p-4 shadow-sm dark:bg-gray-900 print:max-w-none print:shadow-none",
            "papyrus-paper",
          )}
        >
          <h2 className="mb-4 text-center text-base font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
            Parts Manufacturing Management Board
          </h2>

          {/* Header grid */}
          <table className={cn("mb-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Date:</span>
                  <input type="date" className={cellInputClass} {...register("date")} />
                  <FieldError message={errors.date?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Machine No./Line:</span>
                  <input className={cellInputClass} {...register("machineLine")} />
                  <FieldError message={errors.machineLine?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Process:</span>
                  <input className={cellInputClass} {...register("process")} />
                  <FieldError message={errors.process?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Cycle Time:</span>
                  <input className={cellInputClass} {...register("cycleTime")} />
                </td>
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Worker:</span>
                  <input className={cellInputClass} {...register("workerName")} />
                  <FieldError message={errors.workerName?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Part Name:</span>
                  <input className={cellInputClass} {...register("partName")} />
                  <FieldError message={errors.partName?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Target Effic.:</span>
                  <input className={cellInputClass} {...register("targetEfficiency")} />
                </td>
                <td className={cn("p-1", borderClass)} />
              </tr>
              <tr>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Technician:</span>
                  <input className={cellInputClass} {...register("technician")} />
                  <FieldError message={errors.technician?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Part No.:</span>
                  <input className={cellInputClass} {...register("partNo")} />
                  <FieldError message={errors.partNo?.message} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Target Defect:</span>
                  <input className={cellInputClass} {...register("targetDefect")} />
                </td>
                <td className={cn("p-1", borderClass)} />
              </tr>
              <tr>
                <td className={cn("p-1", borderClass)} />
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Mat. Name/Lot:</span>
                  <input className={cellInputClass} {...register("materialLot")} />
                </td>
                <td className={cn("p-1 align-top", borderClass)}>
                  <span className="text-xs font-medium">Std Mold Wt:</span>
                  <input className={cellInputClass} {...register("standardMoldingWeight")} />
                </td>
                <td className={cn("p-1", borderClass)} />
              </tr>
            </tbody>
          </table>

          {/* Production Output Monitor */}
          <div className="overflow-x-auto">
            <table className={cn("w-full min-w-[900px] border-collapse text-sm", borderClass)}>
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-800">
                  <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
                    PRODUCTION
                    <br />
                    TIME
                  </th>
                  <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
                    PART NAME
                  </th>
                  <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
                    PART NUMBER
                  </th>
                  <th className={cn("p-1 text-center text-xs font-semibold", borderClass)} colSpan={3}>
                    PLAN
                  </th>
                  <th className={cn("p-1 text-center text-xs font-semibold", borderClass)} colSpan={3}>
                    ACTUAL
                  </th>
                  <th className={cn("p-1 text-center text-xs font-semibold", borderClass)} colSpan={3}>
                    DIFFERENCES
                  </th>
                  <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
                    REASON FOR
                    <br />
                    DELAY/ADVANCE
                  </th>
                  <th className={cn("p-1 text-xs font-semibold", borderClass)} rowSpan={2}>
                    CHECKED
                    <br />
                    BY
                  </th>
                </tr>
                <tr className="bg-gray-50 dark:bg-gray-800">
                  {["RH", "LH", "Sum", "RH", "LH", "Sum", "RH", "LH", "Sum"].map((label, i) => (
                    <th key={i} className={cn("p-1 text-xs font-medium", borderClass)}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {HOUR_SLOTS.map((slot, index) => {
                  const calc = computedSlots[index];
                  const slotIndex = index as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
                  return (
                    <tr key={slot}>
                      <td className={cn("p-1 text-xs font-medium whitespace-nowrap", borderClass)}>
                        {slot}
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "partName"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "partNumber"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          type="number"
                          min={0}
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "planRhQty"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          type="number"
                          min={0}
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "planLhQty"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <ReadOnlyValue value={calc?.planSum} />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          type="number"
                          min={0}
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "actualRhQty"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          type="number"
                          min={0}
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "actualLhQty"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <ReadOnlyValue value={calc?.actualSum} />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <ReadOnlyValue value={calc?.differenceRh} diff />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <ReadOnlyValue value={calc?.differenceLh} diff />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <ReadOnlyValue value={calc?.differenceSum} diff />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "reason"))}
                        />
                      </td>
                      <td className={cn("p-1", borderClass)}>
                        <input
                          className={cellInputClass}
                          {...register(slotFieldPath(slotIndex, "checkedBy"))}
                        />
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-gray-50 font-medium dark:bg-gray-800">
                  <td className={cn("p-1 text-xs", borderClass)} colSpan={3}>
                    TOTALS (auto)
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.planRh} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.planLh} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.planSum} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.actualRh} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.actualLh} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.actualSum} />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.differenceRh} diff />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.differenceLh} diff />
                  </td>
                  <td className={cn("p-1", borderClass)}>
                    <ReadOnlyValue value={grandTotals.differenceSum} diff />
                  </td>
                  <td className={cn("p-1", borderClass)} colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Bottom section */}
          <table className={cn("mt-4 w-full border-collapse text-sm", borderClass)}>
            <tbody>
              <tr>
                <td className={cn("w-1/2 p-2 align-top", borderClass)}>
                  <div className="mb-2">
                    <span className="text-xs font-medium">Start Count:</span>
                    <input
                      type="number"
                      min={0}
                      className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                      {...register("startCount")}
                    />
                  </div>
                  <div>
                    <span className="text-xs font-medium">End Count:</span>
                    <input
                      type="number"
                      min={0}
                      className={cn(cellInputClass, "mt-1 block w-full border-b border-gray-300 dark:border-gray-600")}
                      {...register("endCount")}
                    />
                  </div>
                </td>
                <td className={cn("w-1/2 p-2 align-top", borderClass)}>
                  <span className="text-xs font-semibold uppercase">
                    Approved By (Manager):
                  </span>
                  <input
                    className={cn(cellInputClass, "mt-2 block w-full border-b border-gray-300 dark:border-gray-600")}
                    {...register("approvedBy")}
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </form>
      </div>
    </div>
  );
}
