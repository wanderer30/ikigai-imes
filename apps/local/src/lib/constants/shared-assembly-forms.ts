import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";

/** Assembly records shared by all users (not owned by their creator). */
export const SHARED_ASSEMBLY_FORM_NAMES: readonly string[] = [
  MANAGEMENT_BOARD_FORM_NAME,
  PCR_ASSEMBLY_FORM_NAME,
  DEFECT_LOSS_REPORT_FORM_NAME,
];

/**
 * Assembly defects are counted once, from PMB cells. DLR and PCR quantities
 * are excluded from dashboard quantity totals.
 */
export const DASHBOARD_QUANTITY_EXCLUDED_FORM_NAMES: readonly string[] = [
  PCR_ASSEMBLY_FORM_NAME,
  DEFECT_LOSS_REPORT_FORM_NAME,
];

/** Shown on the disabled Report Defect button until the DLR v2 seed has been run. */
export const DLR_V2_UNAVAILABLE_MESSAGE = "DLR v2 form not installed";

export function isSharedAssemblyForm(formName: string | null | undefined): boolean {
  return formName != null && SHARED_ASSEMBLY_FORM_NAMES.includes(formName);
}
