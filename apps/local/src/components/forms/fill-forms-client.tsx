"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  FORM_DEPARTMENTS,
  normalizeFormDepartment,
  type FormDepartment,
} from "@/lib/constants/form-departments";
import {
  FormDepartmentGroup,
  type FillFormItem,
} from "@/components/forms/FormDepartmentGroup";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";

type FillFormsClientProps = {
  forms: FillFormItem[];
};

function groupByDepartment(forms: FillFormItem[]): Record<FormDepartment, FillFormItem[]> {
  const grouped: Record<FormDepartment, FillFormItem[]> = {
    Molding: [],
    Assembly: [],
    General: [],
  };

  for (const form of forms) {
    grouped[normalizeFormDepartment(form.department)].push(form);
  }

  return grouped;
}

export function FillFormsClient({ forms }: FillFormsClientProps) {
  const [search, setSearch] = useState("");

  const filteredForms = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return forms;
    return forms.filter((form) => form.name.toLowerCase().includes(query));
  }, [forms, search]);

  const grouped = useMemo(() => groupByDepartment(filteredForms), [filteredForms]);

  const allGrouped = useMemo(() => groupByDepartment(forms), [forms]);

  const groupsWithForms = FORM_DEPARTMENTS.filter((dept) => grouped[dept].length > 0);
  const totalGroupsWithForms = FORM_DEPARTMENTS.filter((dept) => allGrouped[dept].length > 0);
  const showHeaders =
    search.trim() !== "" || totalGroupsWithForms.length > 1;

  if (forms.length === 0) {
    return null;
  }

  return (
    <div className="space-y-8">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <Input
          placeholder="Search forms by name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-10 pl-9"
        />
      </div>

      {filteredForms.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center",
            surfaces.card,
          )}
        >
          <p className="text-lg font-medium text-slate-900 dark:text-slate-100">
            No forms found for your search
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Try a different search term.
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {groupsWithForms.map((department) => (
            <FormDepartmentGroup
              key={department}
              department={department}
              forms={grouped[department]}
              showHeader={showHeaders}
            />
          ))}
        </div>
      )}
    </div>
  );
}
