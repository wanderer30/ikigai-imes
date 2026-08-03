import type { FormDepartment } from "@/lib/constants/form-departments";

/** Fill Forms departments shown in sidebar and routing (deferred sections hidden). */
export const VISIBLE_FILL_FORMS_DEPARTMENTS = ["Assembly"] as const satisfies readonly FormDepartment[];

export const REPORTS_ENABLED = false;

export function filterVisibleDepartments(departments: FormDepartment[]): FormDepartment[] {
  const visible = new Set<string>(VISIBLE_FILL_FORMS_DEPARTMENTS);
  return departments.filter((department) => visible.has(department));
}
