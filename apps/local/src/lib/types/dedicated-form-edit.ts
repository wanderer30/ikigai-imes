import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import type { AvailableLine } from "@/lib/assembly/shared-records";
import type {
  DefectEventListItem,
  SharedPcrRecord,
} from "@/lib/services/assembly-shared-records.service";
import type { MetadataResolution } from "@/lib/assembly/pmb-metadata";
import type { PcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";

/** Shared Assembly records for the current production day (Assembly page and standalone DLR page). */
export type AssemblyWorkflowContext = {
  productionDayKey: string;
  availableLines: AvailableLine[];
  dlrV2Installed: boolean;
  /** Latest DLR version lacks the v2 fields: Report Defect is disabled (derived boards stay derived). */
  dlrV2Error: string | null;
  /** First production day whose PMB Defective Qty comes from Defect Loss Reports. */
  dlrCutoverDayKey: string | null;
  currentUserId: string;
  isAdmin: boolean;
  defectEvents: DefectEventListItem[];
  /** Initial shared PCR (unused when PCR is loaded per selected line). */
  sharedPcr: SharedPcrRecord | null;
  /** Initial PCR prefill (unused when PCR is loaded per selected line). */
  pcrInitialPrefill: PcrLinePrefill | null;
};

/** Stored source line of an existing PCR (`undefined` = legacy, not recorded). */
export type PcrSourceInfo = {
  sourceLineKey: string | null | undefined;
  productionDayKey: string;
  /** Lines offered as a reference in Edit; empty in View. */
  availableLines: AvailableLine[];
};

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
  /** Prevent changing Line No.; it follows the Production line selector. */
  lockProductionLine?: boolean;
  /** PMB: Defective Qty cells are projected from Defect Loss Reports (read-only). */
  defectsDerived?: boolean;
  /** PMB: production line of the shared board being shown. */
  lineKey?: string | null;
  /** Process, Line No., Part Name, and Part No. resolved from this record's PMB. */
  pmbMetadata?: MetadataResolution | null;
};

export const ASSEMBLY_DEDICATED_FORM_NAMES = [
  MANAGEMENT_BOARD_FORM_NAME,
  DEFECT_LOSS_REPORT_FORM_NAME,
  PCR_ASSEMBLY_FORM_NAME,
] as const;

export function isAssemblyDedicatedForm(formName: string): boolean {
  return (ASSEMBLY_DEDICATED_FORM_NAMES as readonly string[]).includes(formName);
}
