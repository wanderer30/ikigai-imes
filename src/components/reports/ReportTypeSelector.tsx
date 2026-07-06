"use client";

import { cn } from "@/lib/utils";
import type { ReportType } from "@/lib/validation/reports.schema";

const REPORT_OPTIONS: { value: ReportType; label: string; description: string }[] = [
  {
    value: "submissions-summary",
    label: "Submissions Summary",
    description: "All submissions with status breakdown",
  },
  {
    value: "form-activity",
    label: "Form Activity",
    description: "Per-form submission stats",
  },
  {
    value: "user-activity",
    label: "User Activity",
    description: "Per-user submission counts",
  },
];

type ReportTypeSelectorProps = {
  value: ReportType;
  onChange: (value: ReportType) => void;
};

export function ReportTypeSelector({ value, onChange }: ReportTypeSelectorProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {REPORT_OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "rounded-lg border px-4 py-3 text-left transition-colors",
              selected
                ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600",
            )}
          >
            <p
              className={cn(
                "text-sm font-medium",
                selected ? "text-foreground" : "text-slate-700 dark:text-slate-200",
              )}
            >
              {opt.label}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{opt.description}</p>
          </button>
        );
      })}
    </div>
  );
}
