import { redirect } from "next/navigation";
import {
  FILL_FORMS_DEPARTMENT_ORDER,
  getDepartmentFillRoute,
} from "@/lib/constants/form-departments";
import { getPublishedFormDepartments } from "@/lib/services/form.service";

export default async function FormsPage() {
  const departments = await getPublishedFormDepartments();
  const firstDepartment =
    FILL_FORMS_DEPARTMENT_ORDER.find((department) => departments.includes(department)) ??
    "Assembly";

  redirect(getDepartmentFillRoute(firstDepartment));
}
