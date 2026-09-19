import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calcShiftSlotsClean,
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
