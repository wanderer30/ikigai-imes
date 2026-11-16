import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { FG_ROWS, IP_ROWS } from "@/lib/constants/defect-loss-report";
import { WHOLE_QUANTITY_MESSAGE } from "@/lib/quantities/whole-quantity";
import { assertCountInputsAreText } from "@/test-support/registered-inputs";
import {
  defectLossReportSchema,
  parsePastedDefectRows,
  type DefectLossReportFormValues,
  type DefectRowValues,
} from "./defect-loss-report-schema";

function row(defectQty: DefectRowValues["defectQty"] = ""): DefectRowValues {
  return { defectCodeName: "", processName: "", operatorInspector: "", defectQty, total: "" };
}

function report(fgQuantities: DefectRowValues["defectQty"][] = []): DefectLossReportFormValues {
  return {
    controlNo: "CN-1",
    datePrepared: "2026-10-01",
    partName: "Bracket",
    model: "",
    partNumber: "P-1",
    lineNo: "Line 3",
    productionDate: "2026-10-01",
    shift: "Morning Shift (1st)",
    fgRows: Array.from({ length: FG_ROWS }, (_, i) => row(fgQuantities[i] ?? "")),
    ipRows: Array.from({ length: IP_ROWS }, () => row()),
    fgOverallTotal: "",
    ipOverallTotal: "",
    preparedBy: "",
    preparedByDate: "",
    checkedBy: "",
    checkedByDate: "",
    reportReceivedBy: "",
    reportReceivedByDate: "",
  };
}

/** What the form submits: untouched cells keep their hydrated number, typed cells are input strings. */
function withFg(
  values: DefectLossReportFormValues,
  edits: Record<number, unknown>,
  header: Partial<DefectLossReportFormValues> = {},
): unknown {
  return {
    ...values,
    ...header,
    fgRows: values.fgRows.map((r, i) => (i in edits ? { ...r, defectQty: edits[i] } : r)),
  };
}

function issuePaths(result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return (result.error?.issues ?? []).map((issue) => `${issue.path.join(".")}: ${issue.message}`);
}

const INVALID = ["1.5", "2.5", "-1", "+1", "5-", "abc", "1e3", "1E3", "0x10", "Infinity", 1.5, -1];

describe("DLR form schema (create and edit share the whole-number rule)", () => {
  it("accepts whole numbers and blanks, normalizing leading zeros", () => {
    const result = defectLossReportSchema.safeParse(withFg(report(), { 0: "7", 1: "007", 2: "", 3: 12 }));
    assert.equal(result.success, true, issuePaths(result).join("; "));
    assert.deepEqual(
      result.data?.fgRows.slice(0, 4).map((r) => r.defectQty),
      [7, 7, "", 12],
    );
  });

  it("rejects decimals, signs, scientific notation and hex, on that cell only", () => {
    for (const raw of INVALID) {
      const result = defectLossReportSchema.safeParse(withFg(report(), { 0: raw }));
      assert.deepEqual(issuePaths(result), [`fgRows.0.defectQty: ${WHOLE_QUANTITY_MESSAGE}`], String(raw));
    }
  });

  it("an edit that keeps a whole-number value saves an unrelated change", () => {
    const stored = report([4, 2]);
    const result = defectLossReportSchema.safeParse(withFg(stored, {}, { controlNo: "CN-2" }));
    assert.equal(result.success, true, issuePaths(result).join("; "));
    assert.equal(result.data?.controlNo, "CN-2");
  });

  it("an edit to a decimal is rejected, and a hydrated decimal no longer passes", () => {
    const stored = report([4, 2]);
    assert.deepEqual(issuePaths(defectLossReportSchema.safeParse(withFg(stored, { 1: "2.5" }))), [
      `fgRows.1.defectQty: ${WHOLE_QUANTITY_MESSAGE}`,
    ]);
    assert.deepEqual(issuePaths(defectLossReportSchema.safeParse(report([1.5]))), [
      `fgRows.0.defectQty: ${WHOLE_QUANTITY_MESSAGE}`,
    ]);
  });

  it("reports header errors alongside a bad quantity", () => {
    const result = defectLossReportSchema.safeParse(
      withFg(report(), { 1: "2.5" }, { datePrepared: "" }),
    );
    assert.deepEqual(issuePaths(result).sort(), [
      "datePrepared: Date Prepared is required",
      `fgRows.1.defectQty: ${WHOLE_QUANTITY_MESSAGE}`,
    ]);
  });

  it("does not require Part Name, Part No., or Line No.", () => {
    const result = defectLossReportSchema.safeParse(
      withFg(report(), {}, { partName: "", partNumber: "", lineNo: "" }),
    );
    assert.equal(result.success, true, issuePaths(result).join("; "));
  });
});

describe("DefectLossReportForm shared header", () => {
  it("renders Process, Part Name, Part No., and Line No. as read-only", () => {
    const source = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "DefectLossReportForm.tsx"),
      "utf8",
    );
    assert.match(source, /Process:/);
    for (const name of ["partName", "partNumber", "lineNo"]) {
      assert.match(source, new RegExp(`readOnly[\\s\\S]{0,180}\\{\\.\\.\\.register\\("${name}"\\)\\}`));
    }
  });
});

describe("DefectLossReportForm quantity inputs", () => {
  it("Defect Qty is a numeric text input and no input is a number input", () => {
    assertCountInputsAreText(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "DefectLossReportForm.tsx"),
      ['"defectQty"'],
      [],
    );
  });
});

describe("parsePastedDefectRows (Paste from Excel)", () => {
  it("pastes text columns and whole-number quantities", () => {
    const { rows, rejectedQtyRows } = parsePastedDefectRows("Lens\tPress\tAna\t007\r\nBulb\t\t\t3\n", 23);
    assert.deepEqual(rows, [
      { defectCodeName: "Lens", processName: "Press", operatorInspector: "Ana", defectQty: 7 },
      { defectCodeName: "Bulb", defectQty: 3 },
    ]);
    assert.deepEqual(rejectedQtyRows, []);
  });

  it("does not paste quantities that are not whole numbers and lists their rows", () => {
    const text = ["A\t\t\t1e3", "B\t\t\t1.5", "C\t\t\t-2", "D\t\t\t0x10", "E\t\t\t5.0", "F\t\t\t1,000", "G\t\t\t4"].join("\n");
    const { rows, rejectedQtyRows } = parsePastedDefectRows(text, 23);
    assert.deepEqual(rejectedQtyRows, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(
      rows.map((r) => [r.defectCodeName, r.defectQty]),
      [["A", undefined], ["B", undefined], ["C", undefined], ["D", undefined], ["E", undefined], ["F", undefined], ["G", 4]],
    );
  });

  it("skips blank lines and stops at the row limit", () => {
    const { rows } = parsePastedDefectRows("\nA\t\t\t1\n\nB\t\t\t2\nC\t\t\t3", 2);
    assert.deepEqual(rows.map((r) => r.defectCodeName), ["A", "B"]);
  });
});
