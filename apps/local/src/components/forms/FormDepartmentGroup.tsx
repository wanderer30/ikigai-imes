"use client";

import { FileText } from "lucide-react";
import { getDedicatedFillPath } from "@/lib/constants/form-routing";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";
import { ButtonLink } from "@/components/ui/button-link";
import { DepartmentSectionHeader } from "@/components/forms/DepartmentSectionHeader";
import type { FillFormListItem } from "@/lib/services/form.service";

export type FillFormItem = FillFormListItem;

type GeneralFormDepartmentGroupProps = {
  forms: FillFormItem[];
  showHeader: boolean;
};

function FillFormCard({ form }: { form: FillFormItem }) {
  const fillHref = getDedicatedFillPath(form.name, form.id) ?? `/forms/${form.id}/fill`;

  return (
    <div className={cn("flex flex-col rounded-lg p-5", surfaces.card)}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <h2 className="font-medium text-slate-900 dark:text-slate-100">{form.name}</h2>
        <span className="shrink-0 rounded-md border border-green-200 bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-400">
          Published
        </span>
      </div>
      <p className="mb-4 line-clamp-2 flex-1 text-sm text-slate-500 dark:text-slate-400">
        {form.description?.trim() || "No description"}
      </p>
      <ButtonLink className="w-full" href={fillHref}>
        <FileText className="mr-2 h-4 w-4" />
        Fill Form
      </ButtonLink>
    </div>
  );
}

/** Card grid for General department forms only. */
export function GeneralFormDepartmentGroup({
  forms,
  showHeader,
}: GeneralFormDepartmentGroupProps) {
  if (forms.length === 0) return null;

  return (
    <section>
      {showHeader ? (
        <DepartmentSectionHeader department="General" formCount={forms.length} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {forms.map((form) => (
          <FillFormCard key={form.id} form={form} />
        ))}
      </div>
    </section>
  );
}
