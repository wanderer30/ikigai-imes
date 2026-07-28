"use client";

import { ClipboardList, Factory, Wrench } from "lucide-react";
import type { FormDepartment } from "@/lib/constants/form-departments";
import { cn } from "@/lib/utils";

type DepartmentSectionHeaderProps = {
  department: FormDepartment;
  formCount: number;
  showDivider?: boolean;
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

export function DepartmentSectionHeader({
  department,
  formCount,
  showDivider = true,
}: DepartmentSectionHeaderProps) {
  const { icon: Icon, accentClass } = DEPARTMENT_CONFIG[department];

  if (!showDivider) {
    return (
      <div className="mb-4 flex items-center gap-2">
        <Icon className={cn("size-4", accentClass)} />
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {department}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          ({formCount} {formCount === 1 ? "form" : "forms"})
        </span>
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-center gap-2">
      <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
      <div className="flex items-center gap-2 rounded-full bg-gray-100 px-3 py-1 dark:bg-gray-800">
        <Icon className={cn("size-4", accentClass)} />
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {department}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          ({formCount} {formCount === 1 ? "form" : "forms"})
        </span>
      </div>
      <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
    </div>
  );
}
