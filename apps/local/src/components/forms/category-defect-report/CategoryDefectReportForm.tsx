"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SubmissionStatus } from "@prisma/client";
import { toast } from "sonner";
import {
  createCategoryDefectReportAction,
  updateCategoryDefectReportAction,
} from "@/lib/actions/category-defect-report.actions";
import {
  CATEGORY_DEFECTS,
  isValidCategoryQuantityInput,
  type CategoryDefectKey,
} from "@/lib/assembly/category-defect-report";
import { categoryDefectReportHref, categoryReportCanDiscard } from "@/lib/assembly/assembly-forms-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const cellInputClass =
  "w-full min-w-0 border-none bg-transparent p-0 text-sm font-sans outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100";

const readOnlyClass =
  "w-full border-none bg-gray-100 p-1 text-center text-sm font-medium font-sans text-gray-500 outline-none dark:bg-gray-800 dark:text-gray-400";

const borderClass = "border-gray-300 dark:border-gray-600";

const thClass = cn(
  "border border-gray-300 p-1 text-xs font-semibold font-sans text-gray-700 dark:border-gray-600 dark:text-gray-300",
);

const tdClass = cn("border border-gray-300 p-1 font-sans dark:border-gray-600");

function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <p className="mt-0.5 text-xs font-sans text-red-600 dark:text-red-400">{message}</p>;
}

function quantityFieldMessage(value: string): string | null {
  if (isValidCategoryQuantityInput(value)) return null;
  return "Quantity must be a whole number.";
}

export type CategoryDefectFormProps = {
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string;
  process: string;
  lineNo: string;
  partName: string;
  partNo: string;
  message: string | null;
  report: {
    id: string;
    status: SubmissionStatus;
    quantities: Record<CategoryDefectKey, number>;
    canEdit: boolean;
    canCancel: boolean;
  } | null;
  hourReports: Array<{
    id: string;
    status: SubmissionStatus;
    total: number;
    canEdit: boolean;
  }>;
  presentation?: "page" | "dialog";
  onSaved?: () => void | Promise<void>;
  onDismiss?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
};

/** RFC 4122 UUID. `randomUUID` is missing on non-secure pages; `getRandomValues` is not. */
function newReportToken(): string {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === "function") return webCrypto.randomUUID();
  const bytes = new Uint8Array(16);
  webCrypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

export function CategoryDefectReportForm({
  productionDayKey,
  lineKey,
  slotLabel,
  process,
  lineNo,
  partName,
  partNo,
  message,
  report,
  presentation = "page",
  onSaved,
  onDismiss,
  onDirtyChange,
  onBusyChange,
}: CategoryDefectFormProps) {
  const router = useRouter();
  const [reportToken] = useState(newReportToken);
  const initial = useMemo(() => {
    const values: Record<string, string> = {};
    for (const defect of CATEGORY_DEFECTS) {
      // New report: blank inputs. Existing report: show stored values including 0.
      const stored = report?.quantities[defect.key];
      values[defect.key] = stored === undefined ? "" : String(stored);
    }
    return values;
  }, [report]);
  const [quantities, setQuantities] = useState(initial);
  const [saving, setSaving] = useState(false);
  const readOnly = Boolean(report && !report.canEdit);

  useEffect(() => {
    onDirtyChange?.(!categoryReportCanDiscard(quantities, initial));
  }, [quantities, initial, onDirtyChange]);

  useEffect(() => {
    onBusyChange?.(saving);
  }, [saving, onBusyChange]);

  function setQuantity(key: CategoryDefectKey, raw: string) {
    if (!isValidCategoryQuantityInput(raw)) return;
    setQuantities((current) => ({ ...current, [key]: raw }));
  }

  async function save() {
    for (const defect of CATEGORY_DEFECTS) {
      const messageText = quantityFieldMessage(quantities[defect.key] ?? "");
      if (messageText) {
        toast.error(`${defect.label}: ${messageText}`);
        return;
      }
    }
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      for (const defect of CATEGORY_DEFECTS) {
        const value = quantities[defect.key]?.trim() ?? "";
        // Blank → omit → server treats as 0 (full replace). Explicit "0" is kept so zeros persist.
        if (value !== "") payload[defect.key] = value;
      }
      const result = report
        ? await updateCategoryDefectReportAction({ id: report.id, quantities: payload })
        : await createCategoryDefectReportAction({
            reportId: reportToken,
            productionDayKey,
            lineKey,
            slotLabel,
            quantities: payload,
          });
      if (!result.success) {
        toast.error(result.error ?? "Unable to save the category defect report.");
        return;
      }
      toast.success(result.data.status === "exists" ? "This report was already saved." : "Report Defect saved.");
      if (onSaved) {
        await onSaved();
        return;
      }
      router.push(
        categoryDefectReportHref({
          productionDayKey,
          lineKey,
          slotLabel,
          reportId: result.data.id,
        }),
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const dialog = presentation === "dialog";

  return (
    <div className={cn("flex min-h-0 w-full flex-1 flex-col font-sans", !dialog && "px-2 pb-2")}>
      <div className={dialog ? "flex min-h-0 flex-1 flex-col" : "papyrus-paper flex min-h-0 flex-1 flex-col overflow-hidden"}>
        {dialog ? null : (
          <div className={cn("flex shrink-0 items-baseline justify-between gap-3 border-b px-3 py-1.5", borderClass)}>
            <h1 className="text-base font-semibold tracking-wide text-gray-900 dark:text-gray-100">
              Report Defect
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {productionDayKey} · {slotLabel}
            </p>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          {message ? (
            <p className="border-b border-amber-200 bg-amber-50 px-3 py-1 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
              {message}
            </p>
          ) : null}
          <div className={cn("grid grid-cols-2 border-b text-sm", borderClass)}>
            {(
              [
                ["Process", process],
                ["Line No.", lineNo],
                ["Part Name", partName],
                ["Part No.", partNo],
              ] as const
            ).map(([label, value], index) => (
              <div
                key={label}
                className={cn("min-w-0 p-1", index % 2 === 0 && cn("border-r", borderClass))}
              >
                <p className="mb-0.5 text-xs font-semibold">{label}</p>
                <p className={cn(readOnlyClass, "text-left")}>{value || "—"}</p>
              </div>
            ))}
          </div>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800">
                <th className={cn(thClass, "w-40 text-left")}>Category</th>
                <th className={cn(thClass, "text-left")}>Sub-Category</th>
                <th className={cn(thClass, "w-24")}>Quantity</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORY_DEFECTS.map((defect, index) => {
                const start =
                  index === 0 || CATEGORY_DEFECTS[index - 1]!.category !== defect.category;
                const value = quantities[defect.key] ?? "";
                const fieldMessage = readOnly ? null : quantityFieldMessage(value);
                return (
                  <tr key={defect.key}>
                    {start ? (
                      <td
                        rowSpan={categoryGroupSpan(index)}
                        className={cn(tdClass, "align-middle p-1 text-xs font-semibold")}
                      >
                        {defect.category}
                      </td>
                    ) : null}
                    <td className={cn(tdClass, "text-xs")}>{defect.label}</td>
                    <td
                      className={cn(
                        tdClass,
                        !readOnly &&
                          "hover:bg-gray-50 focus-within:bg-gray-50 dark:hover:bg-gray-800 dark:focus-within:bg-gray-800",
                        fieldMessage && "bg-red-50 dark:bg-red-950/40",
                      )}
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        aria-label={`${defect.category} ${defect.label} quantity`}
                        aria-invalid={fieldMessage ? true : undefined}
                        className={cn(
                          readOnly ? readOnlyClass : cn(cellInputClass, "tabular-nums"),
                          "text-center",
                        )}
                        readOnly={readOnly}
                        value={value}
                        onChange={(event) => setQuantity(defect.key, event.target.value)}
                      />
                      <FieldError message={fieldMessage} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className={cn("flex shrink-0 items-center gap-2 border-t px-3 py-1.5", borderClass)}>
          {readOnly ? null : (
            <Button type="button" size="sm" className="font-sans font-medium" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving..." : "Save"}
            </Button>
          )}
          {presentation === "dialog" || onDismiss ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="font-sans font-medium"
              disabled={saving}
              onClick={onDismiss}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
