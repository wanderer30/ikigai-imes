import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  PCR_ASSEMBLY_FIELD_LABELS,
  getDefectCategoryFieldLabel,
  getPartFieldLabel,
  getProcessFieldLabel,
} from "@/lib/constants/production-control-record-assembly";
import { QuantityValidationError } from "@/lib/quantities/whole-quantity";
import { isPcrCountLabel, isPcrDerivedTotalLabel, preparePcrValues } from "./pcr-quantities";

const [P1, P2, P3] = ASSEMBLY_PROCESSES;
const L = {
  plan: PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity,
  s1Completed: getProcessFieldLabel(P1, "completedQuantity"),
  s1Defect: getProcessFieldLabel(P1, "defectQuantity"),
  s1TotalCompleted: getProcessFieldLabel(P1, "totalCompletedQuantity"),
  s1TotalDefect: getProcessFieldLabel(P1, "totalDefectQuantity"),
  s1Break: getProcessFieldLabel(P1, "breakTimeMinutes"),
  s2Completed: getProcessFieldLabel(P2, "completedQuantity"),
  s2Defect: getProcessFieldLabel(P2, "defectQuantity"),
  s2TotalCompleted: getProcessFieldLabel(P2, "totalCompletedQuantity"),
  s2TotalDefect: getProcessFieldLabel(P2, "totalDefectQuantity"),
  dayCompleted: DAY_SUMMARY_FIELD_LABELS.totalCompleted,
  dayDefect: DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
  category: getDefectCategoryFieldLabel("Mis-assembly", 1),
  partQty: getPartFieldLabel(1, "quantity"),
  partLoss: getPartFieldLabel(1, "lossQuantity"),
  remarks: "Sign-off Remarks",
};

/** Field ids equal labels so results read directly. */
const fields = Object.values(L).map((label) => ({ id: label, label }));

function prepare(submitted: Record<string, string>, stored: Record<string, string> = {}) {
  const rows = preparePcrValues({
    fields,
    submitted: Object.entries(submitted).map(([fieldId, value]) => ({ fieldId, value })),
    stored: new Map(Object.entries(stored)),
  });
  return Object.fromEntries(rows.map((r) => [r.fieldId, r.value]));
}

describe("PCR count labels", () => {
  it("lists physical counts and excludes Break Time and text fields", () => {
    for (const label of [
      L.plan,
      L.s1Completed,
      L.s2Defect,
      L.category,
      L.partQty,
      L.partLoss,
      L.dayCompleted,
      getProcessFieldLabel(P3, "completedQuantity"),
      getProcessFieldLabel(P1, "numberOfWorkers"),
    ]) {
      assert.equal(isPcrCountLabel(label), true, label);
    }
    for (const label of [L.s1Break, L.remarks, getPartFieldLabel(1, "partName"), PCR_ASSEMBLY_FIELD_LABELS.productionDate]) {
      assert.equal(isPcrCountLabel(label), false, label);
    }
  });

  it("derives only the shift totals and the day totals", () => {
    for (const label of [L.s1TotalCompleted, L.s2TotalDefect, L.dayCompleted, L.dayDefect]) {
      assert.equal(isPcrDerivedTotalLabel(label), true, label);
    }
    assert.equal(isPcrDerivedTotalLabel(L.s1Completed), false);
    assert.equal(isPcrDerivedTotalLabel(getProcessFieldLabel(P3, "totalCompletedQuantity")), false);
  });
});

describe("preparePcrValues", () => {
  it("normalizes counts, keeps decimal Break Time and text, and recalculates every total", () => {
    const out = prepare({
      [L.plan]: "0100",
      [L.s1Completed]: "40",
      [L.s1Defect]: "2",
      [L.s2Completed]: " 35 ",
      [L.s2Defect]: "",
      [L.s1Break]: "7.5",
      [L.category]: "1",
      [L.partQty]: "12",
      [L.partLoss]: "0",
      [L.remarks]: "ok",
    });
    assert.equal(out[L.plan], "100");
    assert.equal(out[L.s2Completed], "35");
    assert.equal(out[L.s1Break], "7.5");
    assert.equal(out[L.remarks], "ok");
    assert.equal(out[L.s1TotalCompleted], "40");
    assert.equal(out[L.s1TotalDefect], "2");
    assert.equal(out[L.s2TotalCompleted], "35");
    assert.equal(out[L.s2TotalDefect], "");
    assert.equal(out[L.dayCompleted], "75");
    assert.equal(out[L.dayDefect], "2");
  });

  it("ignores client totals, even invalid or forged ones", () => {
    const out = prepare({
      [L.s1Completed]: "10",
      [L.s1TotalCompleted]: "999",
      [L.dayCompleted]: "1.5",
      [L.dayDefect]: "-4",
    });
    assert.equal(out[L.s1TotalCompleted], "10");
    assert.equal(out[L.dayCompleted], "10");
    assert.equal(out[L.dayDefect], "0");
  });

  it("rejects decimals, negatives, scientific notation and hex in any count, naming the field", () => {
    for (const label of [L.plan, L.s1Completed, L.s2Defect, L.category, L.partQty, L.partLoss]) {
      for (const raw of ["1.5", "-1", "1e3", "0x10"]) {
        assert.throws(
          () => prepare({ [label]: raw }),
          (error: unknown) =>
            error instanceof QuantityValidationError && (error as Error).message.includes(`"${label}"`),
          `${label}=${raw}`,
        );
      }
    }
  });

  it("on update, recalculates totals from stored values merged with the submitted ones", () => {
    const out = prepare(
      { [L.s2Completed]: "20" },
      { [L.s1Completed]: "30", [L.s1Defect]: "3", [L.s2Completed]: "5", [L.dayCompleted]: "35" },
    );
    assert.equal(out[L.s2Completed], "20");
    assert.equal(out[L.s2TotalCompleted], "20");
    assert.equal(out[L.s1TotalCompleted], "30");
    assert.equal(out[L.dayCompleted], "50");
    assert.equal(out[L.dayDefect], "3");
    assert.equal(out[L.s1Completed], undefined, "unchanged stored counts are not rewritten");
  });

  it("skips totals whose fields are not in the form version", () => {
    const rows = preparePcrValues({
      fields: [{ id: "c1", label: L.s1Completed }],
      submitted: [{ fieldId: "c1", value: "4" }],
    });
    assert.deepEqual(rows, [{ fieldId: "c1", value: "4" }]);
  });
});
