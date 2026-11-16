import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { WHOLE_QUANTITY_MESSAGE } from "@/lib/quantities/whole-quantity";
import { assertCountInputsAreText } from "@/test-support/registered-inputs";
import { hydratePCRAssemblyValues, pcrAssemblySchema } from "./usePCRAssembly";

function base() {
  return { ...hydratePCRAssemblyValues({}), partName: "Lamp", partNumber: "P-1" };
}

type Values = ReturnType<typeof base>;

function issues(values: unknown) {
  const result = pcrAssemblySchema.safeParse(values);
  return (result.error?.issues ?? []).map((i) => `${i.path.join(".")}: ${i.message}`);
}

function withShift(values: Values, shift: 0 | 1, patch: Record<string, unknown>) {
  return {
    ...values,
    productionShifts: values.productionShifts.map((row, i) => (i === shift ? { ...row, ...patch } : row)),
  };
}

describe("PCR form schema: counts are whole numbers, Break Time may be decimal", () => {
  it("does not require Part Name or Part No.", () => {
    const values = { ...hydratePCRAssemblyValues({}), partName: "", partNumber: "" };
    assert.equal(pcrAssemblySchema.safeParse(values).success, true, issues(values).join("; "));
  });

  it("renders Process, Line No., Part Name, and Part No. as read-only", () => {
    const source = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "PCRAssemblyForm.tsx"),
      "utf8",
    );
    assert.match(source, />Process</);
    assert.match(source, />Line No\.</);
    for (const name of ["partName", "partNumber"]) {
      assert.match(source, new RegExp(`readOnly[\\s\\S]{0,180}\\{\\.\\.\\.register\\("${name}"\\)\\}`));
    }
  });

  it("accepts whole-number counts and a decimal Break Time", () => {
    const values = withShift(base(), 0, { completedQuantity: "40", defectQuantity: "007", breakTimeMinutes: "7.5" });
    const result = pcrAssemblySchema.safeParse({ ...values, productionPlanQuantity: "100" });
    assert.equal(result.success, true, issues(values).join("; "));
    assert.equal(result.data?.productionShifts[0]?.defectQuantity, 7);
    assert.equal(result.data?.productionShifts[0]?.breakTimeMinutes, 7.5);
    assert.equal(result.data?.productionPlanQuantity, 100);
  });

  it("rejects decimals, negatives, scientific notation and hex in every count field", () => {
    for (const raw of ["1.5", "-1", "1e3", "0x10", "+1", "5-", "abc"]) {
      const v = base();
      const bad = {
        ...withShift(v, 1, { completedQuantity: raw, defectQuantity: raw }),
        productionPlanQuantity: raw,
        defectCategories: v.defectCategories.map((row, i) => (i === 0 ? { shift1: raw, shift2: "" } : row)),
        parts: v.parts.map((row, i) => (i === 0 ? { ...row, quantity: raw, lossQuantity: raw } : row)),
      };
      assert.deepEqual(
        issues(bad).sort(),
        [
          `defectCategories.0.shift1: ${WHOLE_QUANTITY_MESSAGE}`,
          `parts.0.lossQuantity: ${WHOLE_QUANTITY_MESSAGE}`,
          `parts.0.quantity: ${WHOLE_QUANTITY_MESSAGE}`,
          `productionPlanQuantity: ${WHOLE_QUANTITY_MESSAGE}`,
          `productionShifts.1.completedQuantity: ${WHOLE_QUANTITY_MESSAGE}`,
          `productionShifts.1.defectQuantity: ${WHOLE_QUANTITY_MESSAGE}`,
        ],
        raw,
      );
    }
  });

  it("still rejects a negative Break Time", () => {
    assert.equal(issues(withShift(base(), 0, { breakTimeMinutes: "-5" })).length, 1);
  });
});

describe("PCRAssemblyForm quantity inputs", () => {
  it("count inputs are numeric text inputs; only Break Time is a number input", () => {
    assertCountInputsAreText(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "PCRAssemblyForm.tsx"),
      [
        '"productionPlanQuantity"',
        ".completedQuantity`",
        ".defectQuantity`",
        "`defectCategories.",
        ".quantity`",
        ".lossQuantity`",
      ],
      [".breakTimeMinutes`"],
    );
  });
});
