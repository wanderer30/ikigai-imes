"use client";

import { cn } from "@/lib/utils";
import type { ReportType } from "@/lib/validation/reports.schema";

const REPORT_OPTIONS: { value: ReportType; label: string }[] = [
  { value: "submissions-summary", label: "Submissions Summary" },
  { value: "form-activity", label: "Form Activity Report" },
  { value: "user-activity", label: "User Activity Report" },
  { value: "workflow-case", label: "Workflow / Case Report" },
];

type ReportTypeSelectorProps = {
  value: ReportType;
  onChange: (value: ReportType) => void;
};

export function ReportTypeSelector({ value, onChange }: ReportTypeSelectorProps) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">Report Type</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {REPORT_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition-colors",
              value === opt.value
                ? "border-primary bg-primary/5 text-foreground"
                : "border-gray-200 text-muted-foreground hover:border-gray-300 dark:border-gray-800",
            )}
          >
            <input
              type="radio"
              name="reportType"
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="accent-primary"
            />
            {opt.label}
          </label>
        ))}
      </div>
    </div>
  );
}
