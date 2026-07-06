import { MOLDING_TALLY_SHEET_NAME, getMoldingFillPath } from "./molding-tally-sheet";
import { PMCR_FORM_NAME, getPMCRFillPath } from "./parts-manufacturing-control-record";

export function getDedicatedFillPath(formName: string, formId: string): string | null {
  if (formName === MOLDING_TALLY_SHEET_NAME) return getMoldingFillPath(formId);
  if (formName === PMCR_FORM_NAME) return getPMCRFillPath(formId);
  return null;
}

/** Live published form — dedicated renderer or generic fill page */
export function getPublishedFormPath(formName: string, formId: string): string {
  return getDedicatedFillPath(formName, formId) ?? `/forms/${formId}/fill`;
}
