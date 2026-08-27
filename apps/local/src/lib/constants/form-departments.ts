import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";

export const FORM_DEPARTMENTS = ["Molding", "Assembly", "General"] as const;

export type FormDepartment = (typeof FORM_DEPARTMENTS)[number];

export const FORM_DEPARTMENT_LABELS: Record<FormDepartment, string> = {
  Molding: "Molding",
  Assembly: "Assembly",
  General: "General",
};

export function normalizeFormDepartment(value: string | null | undefined): FormDepartment {
  if (value === "Molding" || value === "Assembly") return value;
  return "General";
}

export const DEPARTMENT_ROUTE_SLUGS: Record<FormDepartment, string> = {
  Assembly: "assembly",
  Molding: "molding",
  General: "general",
};

export function getDepartmentFillRoute(department: FormDepartment): string {
  return `/forms/${DEPARTMENT_ROUTE_SLUGS[department]}`;
}

/** Preferred order for default department redirect and sidebar sub-nav. */
export const FILL_FORMS_DEPARTMENT_ORDER: FormDepartment[] = [
  "Assembly",
  "Molding",
  "General",
];

/** Preferred tab order within each department fill page. Unknown forms sort last (by name). */
export const FILL_FORM_ORDER_BY_DEPARTMENT: Partial<
  Record<FormDepartment, readonly string[]>
> = {
  Assembly: [
    MANAGEMENT_BOARD_FORM_NAME,
    DEFECT_LOSS_REPORT_FORM_NAME,
    PCR_ASSEMBLY_FORM_NAME,
  ],
};

export function sortFillFormsForDepartment<T extends { name: string }>(
  forms: T[],
  department: FormDepartment,
): T[] {
  const order = FILL_FORM_ORDER_BY_DEPARTMENT[department];
  if (!order?.length) return forms;

  const rank = new Map(order.map((name, index) => [name, index]));
  return [...forms].sort((a, b) => {
    const aRank = rank.get(a.name) ?? Number.MAX_SAFE_INTEGER;
    const bRank = rank.get(b.name) ?? Number.MAX_SAFE_INTEGER;
    if (aRank !== bRank) return aRank - bRank;
    return a.name.localeCompare(b.name);
  });
}
