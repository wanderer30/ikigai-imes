import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";

export type DedicatedFormEditProps = {
  mode?: "create" | "edit" | "view";
  submissionId?: string;
  initialStatus?: string; // SubmissionStatus
  initialValuesByLabel?: Record<string, string>;
  backHref?: string;
  statusOverride?: string; // when admin changes status on edit page
  /** ISO updatedAt for optimistic concurrency (ACTIVE board saves). */
  expectedUpdatedAt?: string;
  /** Stay on Assembly after save instead of navigating to Records. */
  stayOnPageAfterSave?: boolean;
  /** Prevent changing production Date on the ACTIVE day board. */
  lockProductionDate?: boolean;
};

export const ASSEMBLY_DEDICATED_FORM_NAMES = [
  MANAGEMENT_BOARD_FORM_NAME,
  DEFECT_LOSS_REPORT_FORM_NAME,
  PCR_ASSEMBLY_FORM_NAME,
] as const;

export function isAssemblyDedicatedForm(formName: string): boolean {
  return (ASSEMBLY_DEDICATED_FORM_NAMES as readonly string[]).includes(formName);
}
