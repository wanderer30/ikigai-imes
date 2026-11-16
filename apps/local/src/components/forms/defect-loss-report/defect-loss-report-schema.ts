import { z } from "zod";
import { optionalNumberNonNegative as optionalNumber } from "@/lib/utils/dedicated-form-helpers";
import { parseWholeQuantity, wholeQuantityField } from "@/lib/quantities/whole-quantity";
import { FG_ROWS, IP_ROWS } from "@/lib/constants/defect-loss-report";

/** Defect Qty is a count (whole number); Totals are derived from it and recalculated on the server. */
const defectRowSchema = z.object({
  defectCodeName: z.string().optional(),
  processName: z.string().optional(),
  operatorInspector: z.string().optional(),
  defectQty: wholeQuantityField,
  total: optionalNumber,
});

/** Create and edit enforce the same whole-number rule on every Defect Qty. */
export const defectLossReportSchema = z.object({
  controlNo: z.string().optional(),
  datePrepared: z.string().min(1, "Date Prepared is required"),
  partName: z.string().optional(),
  model: z.string().optional(),
  partNumber: z.string().optional(),
  lineNo: z.string().optional(),
  productionDate: z.string().min(1, "Production Date is required"),
  shift: z.string().min(1, "Shift is required"),
  fgRows: z.array(defectRowSchema).length(FG_ROWS),
  ipRows: z.array(defectRowSchema).length(IP_ROWS),
  fgOverallTotal: optionalNumber,
  ipOverallTotal: optionalNumber,
  preparedBy: z.string().optional(),
  preparedByDate: z.string().optional(),
  checkedBy: z.string().optional(),
  checkedByDate: z.string().optional(),
  reportReceivedBy: z.string().optional(),
  reportReceivedByDate: z.string().optional(),
});

export type DefectLossReportFormValues = z.infer<typeof defectLossReportSchema>;
export type DefectRowValues = DefectLossReportFormValues["fgRows"][number];

export type PastedDefectRow = {
  defectCodeName?: string;
  processName?: string;
  operatorInspector?: string;
  defectQty?: number;
};

/**
 * Tab-separated rows from Excel (code, process, operator, qty), up to `maxRows`.
 * A Defect Qty that is not a whole number ("1.5", "-1", "1e3", "0x10") is not
 * pasted; its 1-based row number is listed in `rejectedQtyRows`.
 */
export function parsePastedDefectRows(
  text: string,
  maxRows: number,
): { rows: PastedDefectRow[]; rejectedQtyRows: number[] } {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0).slice(0, maxRows);
  const rejectedQtyRows: number[] = [];
  const rows = lines.map((line, index) => {
    const [defectCodeName, processName, operatorInspector, defectQty] = line
      .split("\t")
      .map((c) => c.trim());
    const row: PastedDefectRow = {};
    if (defectCodeName) row.defectCodeName = defectCodeName;
    if (processName) row.processName = processName;
    if (operatorInspector) row.operatorInspector = operatorInspector;
    if (defectQty) {
      const parsed = parseWholeQuantity(defectQty);
      if (parsed.ok && parsed.value !== "") row.defectQty = parsed.value;
      else rejectedQtyRows.push(index + 1);
    }
    return row;
  });
  return { rows, rejectedQtyRows };
}
