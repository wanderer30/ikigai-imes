"use client";

import { submissionStatusLabels } from "@/lib/constants";
import type { ReportType } from "@/lib/validation/reports.schema";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type FormOption = { id: string; name: string };
type UserOption = { id: string; fullName: string };

export type ReportFilterValues = {
  dateFrom: string;
  dateTo: string;
  formId: string;
  userId: string;
  status: string;
};

type ReportFiltersProps = {
  reportType: ReportType;
  values: ReportFilterValues;
  onChange: (values: ReportFilterValues) => void;
  forms: FormOption[];
  users: UserOption[];
};

function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function ReportFilters({
  reportType,
  values,
  onChange,
  forms,
  users,
}: ReportFiltersProps) {
  const showFormFilter =
    reportType === "submissions-summary" || reportType === "form-activity";
  const showUserFilter =
    reportType === "submissions-summary" || reportType === "user-activity";
  const showStatusFilter = reportType === "submissions-summary";

  function set(field: keyof ReportFilterValues, val: string) {
    onChange({ ...values, [field]: val });
  }

  const fieldClass = "h-9 w-full";

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <FilterField label="Date From" htmlFor="dateFrom">
        <Input
          id="dateFrom"
          type="date"
          value={values.dateFrom}
          onChange={(e) => set("dateFrom", e.target.value)}
          className={fieldClass}
        />
      </FilterField>

      <FilterField label="Date To" htmlFor="dateTo">
        <Input
          id="dateTo"
          type="date"
          value={values.dateTo}
          onChange={(e) => set("dateTo", e.target.value)}
          className={fieldClass}
        />
      </FilterField>

      {showFormFilter ? (
        <FilterField label="Form">
          <Select
            items={{
              all: "All Forms",
              ...Object.fromEntries(forms.map((f) => [f.id, f.name])),
            }}
            value={values.formId || "all"}
            onValueChange={(v) => set("formId", !v || v === "all" ? "" : v)}
          >
            <SelectTrigger className={fieldClass}>
              <SelectValue placeholder="All Forms" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Forms</SelectItem>
              {forms.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
      ) : null}

      {showUserFilter ? (
        <FilterField label="User">
          <Select
            items={{
              all: "All Users",
              ...Object.fromEntries(users.map((u) => [u.id, u.fullName])),
            }}
            value={values.userId || "all"}
            onValueChange={(v) => set("userId", !v || v === "all" ? "" : v)}
          >
            <SelectTrigger className={fieldClass}>
              <SelectValue placeholder="All Users" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Users</SelectItem>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
      ) : null}

      {showStatusFilter ? (
        <FilterField label="Status">
          <Select
            items={{ all: "All Statuses", ...submissionStatusLabels }}
            value={values.status || "all"}
            onValueChange={(v) => set("status", !v || v === "all" ? "" : v)}
          >
            <SelectTrigger className={fieldClass}>
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {Object.entries(submissionStatusLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
      ) : null}
    </div>
  );
}
