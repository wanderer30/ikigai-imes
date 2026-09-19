"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SubmissionStatus } from "@prisma/client";
import { Search, X } from "lucide-react";
import { submissionStatusLabels } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type FormOption = { id: string; name: string };

type SubmissionFiltersProps = {
  basePath: string;
  forms: FormOption[];
  fixedFormId?: string;
  search: string;
  status?: SubmissionStatus;
  dateFrom?: string;
  dateTo?: string;
  productionDayKey?: string;
  lifecycleStatus?: string;
  isAdmin: boolean;
};

type FilterDraft = {
  search: string;
  formId: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  productionDayKey: string;
  lifecycleStatus: string;
};

export function SubmissionFilters({
  basePath,
  forms,
  fixedFormId,
  search,
  status,
  dateFrom,
  dateTo,
  productionDayKey,
  lifecycleStatus,
  isAdmin,
}: SubmissionFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [draft, setDraft] = useState<FilterDraft>(() => ({
    search,
    formId: fixedFormId ?? searchParams.get("formId") ?? "all",
    status: status ?? "all",
    dateFrom: dateFrom ?? "",
    dateTo: dateTo ?? "",
    productionDayKey: productionDayKey ?? "",
    lifecycleStatus: lifecycleStatus ?? "all",
  }));

  useEffect(() => {
    setDraft({
      search,
      formId: fixedFormId ?? searchParams.get("formId") ?? "all",
      status: status ?? "all",
      dateFrom: dateFrom ?? "",
      dateTo: dateTo ?? "",
      productionDayKey: productionDayKey ?? "",
      lifecycleStatus: lifecycleStatus ?? "all",
    });
  }, [
    search,
    status,
    dateFrom,
    dateTo,
    productionDayKey,
    lifecycleStatus,
    fixedFormId,
    searchParams,
  ]);

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    router.push(`${basePath}?${params.toString()}`);
  }

  function applyFilters(e?: React.FormEvent) {
    e?.preventDefault();
    updateParams({
      search: draft.search || undefined,
      formId: !fixedFormId && draft.formId !== "all" ? draft.formId : undefined,
      status: draft.status !== "all" ? draft.status : undefined,
      dateFrom: draft.dateFrom || undefined,
      dateTo: draft.dateTo || undefined,
      productionDayKey: draft.productionDayKey || undefined,
      lifecycleStatus:
        draft.lifecycleStatus !== "all" ? draft.lifecycleStatus : undefined,
      page: "1",
    });
  }

  function clearFilters() {
    router.push(basePath);
  }

  const hasActiveFilters = Boolean(
    search ||
      status ||
      dateFrom ||
      dateTo ||
      productionDayKey ||
      lifecycleStatus ||
      (fixedFormId ? false : searchParams.get("formId")),
  );

  return (
    <div className="no-print sticky top-0 z-10 -mx-1 mb-4 rounded-lg border border-slate-200 bg-white/95 p-3 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
      <form onSubmit={applyFilters}>
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="relative min-w-0 flex-1 lg:min-w-[220px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder={
                isAdmin
                  ? "Search by form name or submitter..."
                  : "Search by form name..."
              }
              value={draft.search}
              onChange={(e) => setDraft((prev) => ({ ...prev, search: e.target.value }))}
              className="h-9 pl-9"
            />
          </div>

          {!fixedFormId ? (
            <Select
              items={{
                all: "All forms",
                ...Object.fromEntries(forms.map((form) => [form.id, form.name])),
              }}
              value={draft.formId}
              onValueChange={(val) =>
                setDraft((prev) => ({ ...prev, formId: val ?? "all" }))
              }
            >
              <SelectTrigger className="h-9 w-full lg:w-44">
                <SelectValue placeholder="Form" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All forms</SelectItem>
                {forms.map((form) => (
                  <SelectItem key={form.id} value={form.id}>
                    {form.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <Select
            items={{ all: "All statuses", ...submissionStatusLabels }}
            value={draft.status}
            onValueChange={(val) =>
              setDraft((prev) => ({ ...prev, status: val ?? "all" }))
            }
          >
            <SelectTrigger className="h-9 w-full lg:w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {Object.entries(submissionStatusLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="date"
            value={draft.dateFrom}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, dateFrom: e.target.value }))
            }
            className="h-9 w-full lg:w-36"
            aria-label="Date from"
          />
          <Input
            type="date"
            value={draft.dateTo}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, dateTo: e.target.value }))
            }
            className="h-9 w-full lg:w-36"
            aria-label="Date to"
          />

          <Input
            type="date"
            value={draft.productionDayKey}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                productionDayKey: e.target.value,
              }))
            }
            className="h-9 w-full lg:w-40"
            aria-label="Production day"
            title="Production day (06:00 boundary)"
          />

          <Select
            items={{
              all: "All lifecycles",
              ACTIVE: "Active",
              ARCHIVED: "Archived",
            }}
            value={draft.lifecycleStatus}
            onValueChange={(val) =>
              setDraft((prev) => ({
                ...prev,
                lifecycleStatus: val ?? "all",
              }))
            }
          >
            <SelectTrigger className="h-9 w-full lg:w-36">
              <SelectValue placeholder="Lifecycle" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All lifecycles</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="ARCHIVED">Archived</SelectItem>
            </SelectContent>
          </Select>

          <Button type="submit" size="sm" className="h-9 shrink-0">
            Apply
          </Button>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-9 shrink-0 text-slate-600 dark:text-slate-400"
            >
              <X className="mr-1.5 size-3.5" />
              Clear Filters
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
