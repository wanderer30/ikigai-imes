import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatProductionDayBoundaryLabel,
  pcrGoodQuantity,
  pcrProductionSummaryFromPrefill,
  pcrShiftGoodQuantities,
  productionDayBoundaryLabels,
} from "./pcr-production-summary";

describe("pcrGoodQuantity", () => {
  it("excludes defective quantity from Actual Sum", () => {
    assert.equal(pcrGoodQuantity(100, 7), 93);
    assert.equal(pcrGoodQuantity(80, 3), 77);
  });

  it("does not go below zero when defects exceed actual", () => {
    assert.equal(pcrGoodQuantity(10, 12), 0);
  });
});

describe("pcrShiftGoodQuantities / pcrProductionSummaryFromPrefill", () => {
  it("returns null when no PMB prefill is available", () => {
    assert.equal(pcrProductionSummaryFromPrefill(null), null);
    assert.equal(pcrProductionSummaryFromPrefill(undefined), null);
  });

  it("uses Actual Sum minus Defective Qty per shift, then sums both shifts", () => {
    const prefill = {
      shift1Completed: 100,
      shift1Defect: 7,
      shift2Completed: 80,
      shift2Defect: 3,
    };
    assert.deepEqual(pcrShiftGoodQuantities(prefill), {
      shift1Good: 93,
      shift2Good: 77,
    });
    assert.deepEqual(pcrProductionSummaryFromPrefill(prefill), {
      totalCompletedQuantity: 93 + 77,
      totalDefectQuantity: 10,
    });
  });

  it("treats zero Actual / Defective as zeros without inventing totals", () => {
    assert.deepEqual(
      pcrProductionSummaryFromPrefill({
        shift1Completed: 0,
        shift1Defect: 0,
        shift2Completed: 0,
        shift2Defect: 0,
      }),
      { totalCompletedQuantity: 0, totalDefectQuantity: 0 },
    );
  });

  it("keeps Total Good Quantity scoped to one line's prefill (another line is not mixed in)", () => {
    const line1 = {
      shift1Completed: 100,
      shift1Defect: 5,
      shift2Completed: 50,
      shift2Defect: 2,
    };
    const line2 = {
      shift1Completed: 400,
      shift1Defect: 10,
      shift2Completed: 300,
      shift2Defect: 20,
    };
    const summary1 = pcrProductionSummaryFromPrefill(line1)!;
    const summary2 = pcrProductionSummaryFromPrefill(line2)!;
    assert.equal(summary1.totalCompletedQuantity, 95 + 48);
    assert.equal(summary2.totalCompletedQuantity, 390 + 280);
    assert.notEqual(summary1.totalCompletedQuantity, summary2.totalCompletedQuantity);
    // Aggregating both lines would be 95+48+390+280 — must not match either line alone.
    assert.notEqual(
      summary1.totalCompletedQuantity,
      summary1.totalCompletedQuantity + summary2.totalCompletedQuantity,
    );
  });
});

describe("productionDayBoundaryLabels", () => {
  it("formats the Asia/Manila 06:00 window for 2026-10-16", () => {
    assert.deepEqual(productionDayBoundaryLabels("2026-10-16"), {
      start: "16/10/2026 06:00 AM",
      end: "17/10/2026 06:00 AM",
    });
  });

  it("rolls the end label across month boundaries", () => {
    assert.deepEqual(productionDayBoundaryLabels("2026-10-31"), {
      start: "31/10/2026 06:00 AM",
      end: "01/11/2026 06:00 AM",
    });
  });

  it("rejects non day-key input instead of using the browser clock", () => {
    assert.equal(productionDayBoundaryLabels(""), null);
    assert.equal(productionDayBoundaryLabels("not-a-date"), null);
  });

  it("formats wall-clock parts without UTC drift", () => {
    assert.equal(
      formatProductionDayBoundaryLabel({
        year: 2026,
        month: 10,
        day: 16,
        hour: 6,
        minute: 0,
      }),
      "16/10/2026 06:00 AM",
    );
  });
});
