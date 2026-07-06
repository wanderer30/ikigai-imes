"use client";

import { submissionStatusLabels } from "@/lib/constants";
import type { ReportType } from "@/lib/validation/reports.schema";
import { Button } from "@/components/ui/button";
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
  onGenerate: () => void;
  loading?: boolean;
};

export function ReportFilters({
  reportType,
  values,
  onChange,
  forms,
  users,
  onGenerate,
  loading,
}: ReportFiltersProps) {
  const showFormFilter =
    reportType === "submissions-summary" || reportType === "form-activity";
  const showUserFilter =
    reportType === "submissions-summary" || reportType === "user-activity";
  const showStatusFilter = reportType === "submissions-summary";

  function set(field: keyof ReportFilterValues, val: string) {
    onChange({ ...values, [field]: val });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-foreground">Filters</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="dateFrom">Date From</Label>
          <Input
            id="dateFrom"
            type="date"
            value={values.dateFrom}
            onChange={(e) => set("dateFrom", e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dateTo">Date To</Label>
          <Input
            id="dateTo"
            type="date"
            value={values.dateTo}
            onChange={(e) => set("dateTo", e.target.value)}
          />
        </div>
        {showFormFilter ? (
          <div className="space-y-1.5">
            <Label>Form</Label>
            <Select
              items={{
                all: "All Forms",
                ...Object.fromEntries(forms.map((f) => [f.id, f.name])),
              }}
              value={values.formId || "all"}
              onValueChange={(v) => set("formId", !v || v === "all" ? "" : v)}
            >
              <SelectTrigger>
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
          </div>
        ) : null}
        {showUserFilter ? (
          <div className="space-y-1.5">
            <Label>User</Label>
            <Select
              items={{
                all: "All Users",
                ...Object.fromEntries(users.map((u) => [u.id, u.fullName])),
              }}
              value={values.userId || "all"}
              onValueChange={(v) => set("userId", !v || v === "all" ? "" : v)}
            >
              <SelectTrigger>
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
          </div>
        ) : null}
        {showStatusFilter ? (
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select
              items={{ all: "All Statuses", ...submissionStatusLabels }}
              value={values.status || "all"}
              onValueChange={(v) => set("status", !v || v === "all" ? "" : v)}
            >
              <SelectTrigger>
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
          </div>
        ) : null}
      </div>
      <Button onClick={onGenerate} disabled={loading}>
        {loading ? "Generating..." : "Generate Report"}
      </Button>
    </div>
  );
}
