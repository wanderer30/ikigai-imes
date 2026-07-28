import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DEFECT_LOSS_REPORT_FILL_PATH,
} from "./defect-loss-report";
import { MOLDING_TALLY_SHEET_NAME, getMoldingFillPath } from "./molding-tally-sheet";
import {
  MANAGEMENT_BOARD_FORM_NAME,
  MANAGEMENT_BOARD_FILL_PATH,
} from "./management-board";
import { PMCR_FORM_NAME, getPMCRFillPath } from "./parts-manufacturing-control-record";
import {
  PCR_ASSEMBLY_FORM_NAME,
  PCR_ASSEMBLY_FILL_PATH,
} from "./production-control-record-assembly";

export function getDedicatedFillPath(formName: string, formId: string): string | null {
  if (formName === MOLDING_TALLY_SHEET_NAME) return getMoldingFillPath(formId);
  if (formName === PMCR_FORM_NAME) return getPMCRFillPath(formId);
  if (formName === MANAGEMENT_BOARD_FORM_NAME) return MANAGEMENT_BOARD_FILL_PATH(formId);
  if (formName === DEFECT_LOSS_REPORT_FORM_NAME) return DEFECT_LOSS_REPORT_FILL_PATH(formId);
  if (formName === PCR_ASSEMBLY_FORM_NAME) return PCR_ASSEMBLY_FILL_PATH(formId);
  return null;
}

/** Live published form — dedicated renderer or generic fill page */
export function getPublishedFormPath(formName: string, formId: string): string {
  return getDedicatedFillPath(formName, formId) ?? `/forms/${formId}/fill`;
}
