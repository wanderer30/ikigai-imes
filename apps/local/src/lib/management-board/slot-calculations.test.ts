import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calcProductionDaySlotsClean,
  calcShiftSlotsClean,
  calcShiftSlotsForDisplay,
  sumGrandTotals,
  toSlotNumber,
} from "./slot-calculations";
import {
  buildSlotIntervals,
  clockToProductionDayMinutes,
  mapTimestampToSlotLabel,
  parseSlotClock,
} from "./slot-time";

describe("slot-calculations", () => {
  it("computes difference and running sums like the Management Board UI", () => {
    const rows = calcShiftSlotsClean([
      { planQty: 100, actualQty: 37 },
      { planQty: 50, actualQty: "" },
      { planQty: "", actualQty: 10 },
    ]);

    assert.equal(rows[0]!.difference, 37 - 100);
    assert.equal(rows[0]!.planSum, 100);
    assert.equal(rows[0]!.actualSum, 37);
    assert.equal(rows[0]!.differenceSum, 37 - 100);

    assert.equal(rows[1]!.difference, 0 - 50);
    assert.equal(rows[1]!.planSum, 150);
    assert.equal(rows[1]!.actualSum, "");
    assert.equal(rows[1]!.differenceSum, 37 - 150);

    assert.equal(rows[2]!.difference, 10 - 0);
    assert.equal(rows[2]!.planSum, "");
    assert.equal(rows[2]!.actualSum, 47);
    assert.equal(rows[2]!.differenceSum, 47 - 150);
  });

  it("increments actual and recalculates difference for a single slot", () => {
    const before = calcShiftSlotsClean([{ planQty: 100, actualQty: 37 }]);
    assert.equal(before[0]!.difference, -63);

    const after = calcShiftSlotsClean([
      { planQty: 100, actualQty: toSlotNumber(before[0]!.actualQty) + 1 },
    ]);
    assert.equal(after[0]!.actualQty, 38);
    assert.equal(after[0]!.difference, -62);
  });

  it("sums grand totals across shifts", () => {
    const totals = sumGrandTotals(
      [{ planQty: 100, actualQty: 40, defectiveQty: 2 }],
      [{ planQty: 50, actualQty: 10, defectiveQty: 1 }],
    );
    assert.equal(totals.totalPlanQty, 150);
    assert.equal(totals.totalActualQty, 50);
    assert.equal(totals.totalDefectiveQty, 3);
    assert.equal(totals.totalDifference, -100);
  });

  it("continues Plan Sum and Actual Sum from Shift 1 into Shift 2", () => {
    // 12 Shift 1 slots at 45 → Plan Sum 540 at end of Shift 1; first Shift 2 slot is 585.
    const shift1 = Array.from({ length: 12 }, () => ({
      planQty: 45 as number | "",
      actualQty: "" as number | "",
    }));
    shift1[0] = { planQty: 45, actualQty: 40 };
    shift1[1] = { planQty: 45, actualQty: 42 };
    const shift2 = [
      { planQty: 45 as number | "", actualQty: 38 as number | "" },
      { planQty: 45 as number | "", actualQty: "" as number | "" },
    ];

    const day = calcProductionDaySlotsClean(shift1, shift2);

    assert.equal(day.shift1[0]!.planSum, 45);
    assert.equal(day.shift1[0]!.actualSum, 40);
    assert.equal(day.shift1.at(-1)!.planSum, 540);
    assert.equal(day.shift1.at(-1)!.actualSum, "");
    assert.equal(day.shift1[1]!.actualSum, 82);

    assert.equal(day.shift2[0]!.planSum, 585);
    assert.equal(day.shift2[0]!.actualSum, 120);
    assert.equal(day.shift2[0]!.difference, 38 - 45);
    assert.equal(day.shift2[0]!.differenceSum, 120 - 585);
    assert.equal(day.shift2[1]!.planSum, 630);
    assert.equal(day.shift2[1]!.actualSum, "");
  });

  it("display calculation blanks values derived from an invalid Plan Qty", () => {
    for (const invalid of ["1.5", "abc", "+1", "5-", "1e3"]) {
      const rows = calcShiftSlotsForDisplay([
        { planQty: 40, actualQty: 38 },
        { planQty: invalid, actualQty: 10 },
        { planQty: 20, actualQty: 18 },
      ]);

      assert.equal(rows[0]!.difference, -2, invalid);
      assert.equal(rows[0]!.planSum, 40, invalid);
      assert.equal(rows[0]!.differenceSum, -2, invalid);

      assert.equal(rows[1]!.planQty, invalid, "the typed text is kept");
      assert.equal(rows[1]!.difference, "", invalid);
      assert.equal(rows[1]!.planSum, "", invalid);
      assert.equal(rows[1]!.differenceSum, "", invalid);
      assert.equal(rows[1]!.actualSum, 48, invalid);

      assert.equal(rows[2]!.difference, -2, invalid);
      assert.equal(rows[2]!.planSum, "", invalid);
      assert.equal(rows[2]!.differenceSum, "", invalid);
      assert.equal(rows[2]!.actualSum, 66, invalid);
    }
  });

  it("display calculation matches calcShiftSlotsClean when every quantity is valid", () => {
    const input = [
      { planQty: "007", actualQty: 5 },
      { planQty: "", actualQty: 3 },
      { planQty: 50, actualQty: "" },
      { planQty: "", actualQty: "" },
    ];
    assert.deepEqual(calcShiftSlotsForDisplay(input), calcShiftSlotsClean(input));
  });

  it("grand totals blank only the totals that depend on an invalid quantity", () => {
    const planInvalid = sumGrandTotals(
      [{ planQty: "1.5", actualQty: 40, defectiveQty: 2 }],
      [{ planQty: 50, actualQty: 10, defectiveQty: 1 }],
    );
    assert.equal(planInvalid.totalPlanQty, "");
    assert.equal(planInvalid.totalPlanSum, "");
    assert.equal(planInvalid.totalDifference, "");
    assert.equal(planInvalid.totalDifferenceSum, "");
    assert.equal(planInvalid.totalActualQty, 50);
    assert.equal(planInvalid.totalActualSum, 50);
    assert.equal(planInvalid.totalDefectiveQty, 3);

    const defectiveInvalid = sumGrandTotals(
      [{ planQty: 100, actualQty: 40, defectiveQty: "abc" }],
      [{ planQty: 50, actualQty: 10, defectiveQty: 1 }],
    );
    assert.equal(defectiveInvalid.totalDefectiveQty, "");
    assert.equal(defectiveInvalid.totalPlanQty, 150);
    assert.equal(defectiveInvalid.totalDifference, -100);
  });
});

describe("slot-time", () => {
  it("parses slot clocks", () => {
    assert.deepEqual(parseSlotClock("6:15"), { hours: 6, minutes: 15 });
    assert.deepEqual(parseSlotClock("00:00"), { hours: 0, minutes: 0 });
  });

  it("maps wall clock to production-day minutes from 06:00", () => {
    assert.equal(clockToProductionDayMinutes(6, 0), 0);
    assert.equal(clockToProductionDayMinutes(6, 15), 15);
    assert.equal(clockToProductionDayMinutes(7, 0), 60);
    assert.equal(clockToProductionDayMinutes(0, 0), 18 * 60);
    assert.equal(clockToProductionDayMinutes(5, 0), 23 * 60);
  });

  it("maps 7:00-8:00 window to that slot (Asia/Manila)", () => {
    const at = new Date("2026-09-16T07:30:00+08:00");
    assert.equal(mapTimestampToSlotLabel(at), "7:00-8:00");
  });

  it("maps break gap 8:05 to previous slot 7:00-8:00 (Asia/Manila)", () => {
    const at = new Date("2026-09-16T08:05:00+08:00");
    assert.equal(mapTimestampToSlotLabel(at), "7:00-8:00");
  });

  it("maps before first slot to first slot (Asia/Manila)", () => {
    const at = new Date("2026-09-16T06:00:00+08:00");
    assert.equal(mapTimestampToSlotLabel(at), "6:15-7:00");
  });

  it("maps overnight shift slot (Asia/Manila)", () => {
    const at = new Date("2026-09-17T01:30:00+08:00");
    assert.equal(mapTimestampToSlotLabel(at), "1:15-2:00");
  });

  it("maps 08:30+08:00 to 8:15-9:00 even when written as UTC", () => {
    const at = new Date("2026-09-19T00:30:00.000Z");
    assert.equal(mapTimestampToSlotLabel(at), "8:15-9:00");
  });

  it("builds non-overlapping forward intervals", () => {
    const intervals = buildSlotIntervals();
    assert.equal(intervals.length, 24);
    for (let i = 0; i < intervals.length; i++) {
      assert.ok(intervals[i]!.endMin > intervals[i]!.startMin);
    }
  });
});
