import { DEFAULT_LINE_LABEL, normalizeLineKey } from "@/lib/assembly/shared-records";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";

const LINE_SCOPED_FORM_NAMES = new Set([
  MANAGEMENT_BOARD_FORM_NAME,
  DEFECT_LOSS_REPORT_FORM_NAME,
  PCR_ASSEMBLY_FORM_NAME,
]);

/**
 * Line shown in Records (for a PCR, its source line). A keyless board, defect report or
 * PCR on a production day belongs to the default line; legacy records without a
 * production day predate line keys, so their line is unknown here.
 */
export function recordLineLabel(row: {
  formName: string;
  productionLineKey: string | null;
  productionDayKey: string | null;
}): string | null {
  const key = normalizeLineKey(row.productionLineKey);
  if (key) return key;
  return row.productionDayKey && LINE_SCOPED_FORM_NAMES.has(row.formName) ? DEFAULT_LINE_LABEL : null;
}
