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
