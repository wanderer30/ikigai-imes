import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { SHIFT_1_SLOTS, SHIFT_2_SLOTS } from "@/lib/constants/management-board";
import { DEFECT_CATEGORIES } from "@/lib/constants/production-control-record-assembly";
import {
  defectRefreshSetValues,
  PCR_SHIFT_DEFECT_PATHS,
} from "@/lib/assembly/pcr-defect-refresh";
import {
  canCancelCategoryReport,
  canEditCategoryReport,
  CATEGORY_DEFECT_TEST_KEYS,
  CATEGORY_DEFECTS,
  categoryReportMetadata,
  categoryShiftRows,
  earlierCategoryEntries,
  isValidCategoryQuantityInput,
  ownedHourQuantity,
  parseCategoryQuantities,
  resolveHourCategoryReportId,
} from "./category-defect-report";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const { partsScratch, purchaseScratch, assemblyScratch } = CATEGORY_DEFECT_TEST_KEYS;

describe("category defect quantities", () => {
  it("accepts zero and omitted quantities, rejects blank, negative, and decimals", () => {
    assert.equal(parseCategoryQuantities({ [partsScratch]: 0 }).ok, true);
    assert.equal(parseCategoryQuantities({}).ok, true);
    assert.equal(parseCategoryQuantities({ [partsScratch]: "" }).ok, false);
    assert.equal(parseCategoryQuantities({ [partsScratch]: -1 }).ok, false);
    assert.equal(parseCategoryQuantities({ [partsScratch]: "1.5" }).ok, false);
    assert.equal(parseCategoryQuantities({ "not-a-category": 1 }).ok, false);
    const parsed = parseCategoryQuantities({ [partsScratch]: "2", [purchaseScratch]: 0 });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.quantities[partsScratch], 2);
      assert.equal(parsed.quantities[purchaseScratch], 0);
      assert.equal(parsed.quantities[assemblyScratch], 0);
    }
    assert.equal(isValidCategoryQuantityInput(""), true);
    assert.equal(isValidCategoryQuantityInput("0"), true);
    assert.equal(isValidCategoryQuantityInput("12"), true);
    assert.equal(isValidCategoryQuantityInput("-1"), false);
    assert.equal(isValidCategoryQuantityInput("1.5"), false);
    assert.equal(isValidCategoryQuantityInput("a"), false);
  });

  it("never adds a Defect Loss Report total to category quantities", () => {
    assert.equal(ownedHourQuantity({ dlrOwned: true, dlrTotal: 4, categoryTotal: 9 }), 4);
    assert.equal(ownedHourQuantity({ dlrOwned: false, dlrTotal: 4, categoryTotal: 9 }), 9);
  });

  it("resolves + Report to the latest non-cancelled hour report", () => {
    assert.equal(resolveHourCategoryReportId([], null), null);
    assert.equal(
      resolveHourCategoryReportId(
        [
          { id: "a", status: "PENDING", createdAt: "2026-10-15T01:00:00.000Z" },
          { id: "b", status: "CANCELLED", createdAt: "2026-10-15T02:00:00.000Z" },
          { id: "c", status: "PENDING", createdAt: "2026-10-15T01:30:00.000Z" },
        ],
        null,
      ),
      "c",
    );
    assert.equal(
      resolveHourCategoryReportId(
        [{ id: "a", status: "PENDING", createdAt: "2026-10-15T01:00:00.000Z" }],
        " explicit-id ",
      ),
      "explicit-id",
    );
    assert.equal(
      resolveHourCategoryReportId(
        [{ id: "a", status: "CANCELLED", createdAt: "2026-10-15T01:00:00.000Z" }],
        null,
      ),
      null,
    );
  });

  it("lists the Assembly FG / Parts Manufacturing / Purchase Parts catalog", () => {
    assert.equal(CATEGORY_DEFECTS.length, 35);
    assert.deepEqual(
      [...new Set(CATEGORY_DEFECTS.map((row) => row.category))],
      ["Assembly FG", "Parts Manufacturing", "Purchase Parts"],
    );
    assert.ok(CATEGORY_DEFECTS.some((row) => row.label === "LIGH TEST N.G"));
  });
});

describe("PCR category rows", () => {
  const day = "2026-10-15";
  const shift1 = SHIFT_1_SLOTS[0];
  const shift2 = SHIFT_2_SLOTS[1];

  it("follows the shift slot lists and ignores DLR-owned hours", () => {
    const rows = categoryShiftRows(
      [
        {
          productionDayKey: day,
          productionLineKey: "1",
          slotLabel: shift1,
          status: "PENDING",
          quantities: [{ categoryKey: partsScratch, quantity: 2 }],
        },
        {
          productionDayKey: day,
          productionLineKey: "1",
          slotLabel: shift2,
          status: "PENDING",
          quantities: [{ categoryKey: partsScratch, quantity: 3 }],
        },
        {
          productionDayKey: day,
          productionLineKey: "1",
          slotLabel: shift1,
          status: "CANCELLED",
          quantities: [{ categoryKey: partsScratch, quantity: 8 }],
        },
        {
          productionDayKey: day,
          productionLineKey: "2",
          slotLabel: shift2,
          status: "PENDING",
          quantities: [{ categoryKey: partsScratch, quantity: 5 }],
        },
      ],
      { dayKey: day, lineKey: "1", dlrOwnedSlots: new Set([shift1]) },
    );
    const scratch = rows.find((row) => row.key === partsScratch);
    assert.equal(scratch?.shift1, 0);
    assert.equal(scratch?.shift2, 3);
    assert.equal(scratch?.total, 3);
    assert.equal(rows.length, 35);
  });

  it("leaves refresh defect totals on the two process shift inputs", () => {
    const rows = categoryShiftRows(
      [
        {
          productionDayKey: day,
          productionLineKey: "1",
          slotLabel: shift2,
          status: "PENDING",
          quantities: [{ categoryKey: purchaseScratch, quantity: 6 }],
        },
      ],
      { dayKey: day, lineKey: "1", dlrOwnedSlots: new Set() },
    );
    assert.equal(rows.find((row) => row.key === purchaseScratch)?.total, 6);
    const assigned = defectRefreshSetValues({ shift1Defect: 4, shift2Defect: 0 });
    assert.deepEqual(
      assigned.map((item) => item.path),
      [...PCR_SHIFT_DEFECT_PATHS],
    );
    assert.deepEqual(assigned.map((item) => item.value), [4, ""]);
  });
});

describe("earlier PCR category entries", () => {
  it("renders stored 22-row values and skips blanks", () => {
    const entries = earlierCategoryEntries(
      DEFECT_CATEGORIES.map((category, index) => ({
        category,
        customLabel: category === "Others 1" ? "Scratch" : "",
        shift1: index === 0 ? 2 : index === 8 ? 0 : "",
        shift2: index === 0 ? "" : index === 8 ? 1 : "",
      })),
    );
    assert.equal(entries.length, 2);
    assert.equal(entries[0]?.category, DEFECT_CATEGORIES[0]);
    assert.equal(entries[0]?.shift1, 2);
    assert.equal(entries[0]?.shift2, "");
    assert.equal(entries[0]?.total, 2);
    assert.equal(entries[1]?.category, "Others 1: Scratch");
    assert.equal(entries[1]?.shift1, 0);
    assert.equal(entries[1]?.total, 1);
    assert.equal(earlierCategoryEntries([]).length, 0);
  });

  it("is separate from the live category table in the PCR form", () => {
    const form = readFileSync(
      path.join(root, "src/components/forms/production-control-record-assembly/PCRAssemblyForm.tsx"),
      "utf8",
    );
    const table = form.slice(
      form.indexOf("QUANTITY OF IN-PROCESS DEFECTS"),
      form.indexOf("4M & Concessions"),
    );
    assert.match(table, /Earlier category entries/);
    assert.match(table, /CATEGORY_DEFECTS/);
    assert.match(table, /Sub-Category/);
    assert.match(table, /readOnly/);
    assert.doesNotMatch(table, /register\(`defectCategories/);
    assert.equal(CATEGORY_DEFECTS.length, 35);
    assert.equal(DEFECT_CATEGORIES.length, 22);
  });
});

describe("category report permissions", () => {
  it("matches the shared edit rule and the reporter cancel rule", () => {
    assert.equal(canEditCategoryReport("PENDING", false), true);
    assert.equal(canEditCategoryReport("DONE", false), false);
    assert.equal(canEditCategoryReport("DONE", true), true);
    assert.equal(canCancelCategoryReport({ status: "PENDING", createdBy: "u1" }, "u2", false), false);
    assert.equal(canCancelCategoryReport({ status: "PENDING", createdBy: "u1" }, "u1", false), true);
    assert.equal(canCancelCategoryReport({ status: "CANCELLED", createdBy: "u1" }, "admin", true), false);
  });
});

describe("category report metadata", () => {
  it("keeps a snapshot when the board is missing and uses the board when it is filled", () => {
    const kept = categoryReportMetadata({
      board: null,
      snapshot: { partName: "Bracket", partNo: "BR-1", lineNo: "Line 1" },
      lineKey: "1",
    });
    assert.equal(kept.applied.partName, "Bracket");
    assert.equal(kept.applied.partNo, "BR-1");
    assert.match(kept.message ?? "", /No Production Management Board exists/);

    const fromBoard = categoryReportMetadata({
      board: { process: "Assembly", lineNo: "", partName: "Lens", partNo: "L-9" },
      snapshot: { partName: "Bracket", partNo: "BR-1", lineNo: "Saved line" },
      lineKey: "1",
    });
    assert.equal(fromBoard.applied.partName, "Lens");
    assert.equal(fromBoard.applied.partNo, "L-9");
    assert.equal(fromBoard.applied.lineNo, "Saved line");
  });
});
