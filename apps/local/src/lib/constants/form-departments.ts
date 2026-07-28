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
