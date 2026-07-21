"use client";

import { useState } from "react";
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
  isAdmin: boolean;
};

export function SubmissionFilters({
  basePath,
  forms,
  fixedFormId,
  search,
  status,
  dateFrom,
  dateTo,
  isAdmin,
}: SubmissionFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);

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

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    updateParams({ search: searchInput || undefined, page: "1" });
  }

  function clearFilters() {
    router.push(basePath);
  }

  const hasActiveFilters =
  Boolean(search || status || dateFrom || dateTo || (fixedFormId ? false : searchParams.get("formId")));

  return (
    <div className="no-print sticky top-0 z-10 -mx-1 mb-4 rounded-lg border border-slate-200 bg-white/95 p-3 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <form onSubmit={handleSearch} className="relative min-w-0 flex-1 lg:min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder={
              isAdmin
                ? "Search by form name or submitter..."
                : "Search by form name..."
            }
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-9 pl-9"
          />
        </form>

        {!fixedFormId ? (
          <Select
            items={{
              all: "All forms",
              ...Object.fromEntries(forms.map((form) => [form.id, form.name])),
            }}
            value={searchParams.get("formId") ?? "all"}
            onValueChange={(val) =>
              updateParams({
                formId: !val || val === "all" ? undefined : val,
                page: "1",
              })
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
          value={status ?? "all"}
          onValueChange={(val) =>
            updateParams({
              status: !val || val === "all" ? undefined : val,
              page: "1",
            })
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
          value={dateFrom ?? ""}
          onChange={(e) =>
            updateParams({ dateFrom: e.target.value || undefined, page: "1" })
          }
          className="h-9 w-full lg:w-36"
          aria-label="Date from"
        />
        <Input
          type="date"
          value={dateTo ?? ""}
          onChange={(e) =>
            updateParams({ dateTo: e.target.value || undefined, page: "1" })
          }
          className="h-9 w-full lg:w-36"
          aria-label="Date to"
        />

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
    </div>
  );
}
