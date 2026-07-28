"use client";

import { ClipboardList, Factory, FileText, Wrench } from "lucide-react";
import type { FormDepartment } from "@/lib/constants/form-departments";
import { getDedicatedFillPath } from "@/lib/constants/form-routing";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";
import { ButtonLink } from "@/components/ui/button-link";

export type FillFormItem = {
  id: string;
  name: string;
  description: string | null;
  department: string;
};

type FormDepartmentGroupProps = {
  department: FormDepartment;
  forms: FillFormItem[];
  showHeader: boolean;
};

const DEPARTMENT_CONFIG: Record<
  FormDepartment,
  { icon: typeof Factory; accentClass: string }
> = {
  Molding: {
    icon: Factory,
    accentClass: "text-blue-600 dark:text-blue-400",
  },
  Assembly: {
    icon: Wrench,
    accentClass: "text-green-600 dark:text-green-400",
  },
  General: {
    icon: ClipboardList,
    accentClass: "text-slate-600 dark:text-slate-400",
  },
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

export function FormDepartmentGroup({ department, forms, showHeader }: FormDepartmentGroupProps) {
  if (forms.length === 0) return null;

  const { icon: Icon, accentClass } = DEPARTMENT_CONFIG[department];

  return (
    <section>
      {showHeader ? (
        <div className="mb-4 flex items-center gap-2">
          <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
          <div className="flex items-center gap-2 rounded-full bg-gray-100 px-3 py-1 dark:bg-gray-800">
            <Icon className={cn("size-4", accentClass)} />
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {department}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              ({forms.length} {forms.length === 1 ? "form" : "forms"})
            </span>
          </div>
          <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {forms.map((form) => (
          <FillFormCard key={form.id} form={form} />
        ))}
      </div>
    </section>
  );
}
