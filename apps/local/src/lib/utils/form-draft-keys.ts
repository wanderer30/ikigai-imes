import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MOLDING_TALLY_SHEET_NAME } from "@/lib/constants/molding-tally-sheet";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PMCR_FORM_NAME } from "@/lib/constants/parts-manufacturing-control-record";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";

const DRAFT_KEY_BY_FORM_NAME: Record<string, (formId: string) => string> = {
  [MOLDING_TALLY_SHEET_NAME]: (formId) => `molding-tally-draft-${formId}`,
  [PMCR_FORM_NAME]: (formId) => `pmcr-draft-${formId}`,
  [MANAGEMENT_BOARD_FORM_NAME]: (formId) => `mgmt-board-draft-${formId}`,
  [DEFECT_LOSS_REPORT_FORM_NAME]: (formId) => `defect-loss-draft-${formId}`,
  [PCR_ASSEMBLY_FORM_NAME]: (formId) => `pcr-assembly-draft-${formId}`,
};

export function getDraftStorageKey(formName: string, formId: string): string | null {
  const builder = DRAFT_KEY_BY_FORM_NAME[formName];
  return builder ? builder(formId) : null;
}

export function hasFormDraft(formName: string, formId: string): boolean {
  if (typeof window === "undefined") return false;
  const key = getDraftStorageKey(formName, formId);
  if (key) {
    return localStorage.getItem(key) !== null;
  }
  return Object.keys(localStorage).some((storageKey) => storageKey.includes(formId));
}

const SESSION_SUBMIT_PREFIX = "fill-form-submitted-";

export function markFormSubmittedInSession(formId: string): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(`${SESSION_SUBMIT_PREFIX}${formId}`, "1");
}

export function hasFormSubmittedInSession(formId: string): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(`${SESSION_SUBMIT_PREFIX}${formId}`) === "1";
}

/** Shorter labels for mobile tab bar */
export const FORM_TAB_SHORT_LABELS: Record<string, string> = {
  [MOLDING_TALLY_SHEET_NAME]: "Tally Sheet",
  [PMCR_FORM_NAME]: "Parts Mfg Control",
  [MANAGEMENT_BOARD_FORM_NAME]: "Mgmt Board",
  [DEFECT_LOSS_REPORT_FORM_NAME]: "Defect Loss",
  [PCR_ASSEMBLY_FORM_NAME]: "PCR Assembly",
};

export function getFormTabLabel(formName: string, compact = false): string {
  if (compact && FORM_TAB_SHORT_LABELS[formName]) {
    return FORM_TAB_SHORT_LABELS[formName];
  }
  return formName;
}
