import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getProductionDayKey,
  parseQuantityValue,
} from "@mes/shared";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import {
  buildProductionOutputSeries,
  emptyProductionOutputSeries,
  isActiveBoardForProductionDay,
  productionOutputSlots,
  type ChartBoardRow,
} from "./production-output-series";

function board(partial: {
  day?: string | null;
  lifecycle?: string | null;
  createdAt?: Date;
  values?: ChartBoardRow["values"];
}): ChartBoardRow {
  return {
    productionDayKey: partial.day === undefined ? "2026-09-19" : partial.day,
    lifecycleStatus: partial.lifecycle === undefined ? "ACTIVE" : partial.lifecycle,
    createdAt: partial.createdAt ?? new Date("2026-09-19T08:00:00+08:00"),
    values: partial.values ?? [],
  };
}

function slotValue(slot: string, field: "Plan Quantity" | "Actual Quantity", value: string) {
  return { field: { label: getSlotFieldLabel(slot, field) }, value };
}

describe("production-output-series", () => {
  it("returns slots in Management Board order (shift 1 then shift 2)", () => {
    const slots = productionOutputSlots();
    assert.deepEqual(slots, [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS]);
    assert.equal(slots[0], "6:15-7:00");
    assert.equal(slots[SHIFT_1_SLOTS.length], "18:00-19:00");
    assert.equal(slots.at(-1), "5:00-6:00");
  });

  it("maps Plan Quantity to planQty (line) and Actual Quantity to actualQty (bars)", () => {
    const slot = SHIFT_1_SLOTS[2]!; // 8:15-9:00
    const series = buildProductionOutputSeries(
      [
        board({
          values: [
            slotValue(slot, "Plan Quantity", "120"),
            slotValue(slot, "Actual Quantity", "45"),
          ],
        }),
      ],
      "2026-09-19",
    );

    const point = series.find((p) => p.slotLabel === slot);
    assert.ok(point);
    assert.equal(point.planQty, 120);
    assert.equal(point.actualQty, 45);
  });

  it("treats missing Plan and Actual values as 0", () => {
    const series = buildProductionOutputSeries([board({ values: [] })], "2026-09-19");
    assert.equal(series.length, SHIFT_1_SLOTS.length + SHIFT_2_SLOTS.length);
    for (const point of series) {
      assert.equal(point.planQty, 0);
      assert.equal(point.actualQty, 0);
    }
    assert.equal(parseQuantityValue(null), 0);
    assert.equal(parseQuantityValue(""), 0);
    assert.equal(parseQuantityValue("  "), 0);
  });

  it("ignores Target Efficiency / Target Defect headers", () => {
    const slot = SHIFT_1_SLOTS[0]!;
    const series = buildProductionOutputSeries(
      [
        board({
          values: [
            { field: { label: "Target Efficiency (%)" }, value: "95" },
            { field: { label: "Target Defect (%)" }, value: "2" },
            slotValue(slot, "Plan Quantity", "10"),
            slotValue(slot, "Actual Quantity", "3"),
          ],
        }),
      ],
      "2026-09-19",
    );
    const point = series.find((p) => p.slotLabel === slot)!;
    assert.equal(point.planQty, 10);
    assert.equal(point.actualQty, 3);
  });

  it("skips ARCHIVED boards and other production days", () => {
    const slot = SHIFT_1_SLOTS[0]!;
    const series = buildProductionOutputSeries(
      [
        board({
          lifecycle: "ARCHIVED",
          values: [slotValue(slot, "Actual Quantity", "99")],
        }),
        board({
          day: "2026-09-18",
          values: [slotValue(slot, "Actual Quantity", "50")],
        }),
        board({
          values: [slotValue(slot, "Actual Quantity", "7")],
        }),
      ],
      "2026-09-19",
    );
    assert.equal(series[0]!.actualQty, 7);
  });

  it("uses Asia/Manila 06:00 production-day boundary for chart day selection", () => {
    const beforeBoundary = new Date("2026-09-19T05:59:00+08:00");
    const atBoundary = new Date("2026-09-19T06:00:00+08:00");
    assert.equal(getProductionDayKey(beforeBoundary), "2026-09-18");
    assert.equal(getProductionDayKey(atBoundary), "2026-09-19");

    const slot = SHIFT_1_SLOTS[0]!;
    const overnightBoard = board({
      day: getProductionDayKey(beforeBoundary),
      createdAt: beforeBoundary,
      values: [slotValue(slot, "Actual Quantity", "11")],
    });
    const morningBoard = board({
      day: getProductionDayKey(atBoundary),
      createdAt: atBoundary,
      values: [slotValue(slot, "Actual Quantity", "22")],
    });

    assert.equal(
      isActiveBoardForProductionDay(overnightBoard, "2026-09-19"),
      false,
    );
    assert.equal(
      isActiveBoardForProductionDay(morningBoard, "2026-09-19"),
      true,
    );

    const series = buildProductionOutputSeries(
      [overnightBoard, morningBoard],
      getProductionDayKey(atBoundary),
    );
    assert.equal(series[0]!.actualQty, 22);
  });

  it("empty series has zeros for every slot before any boards are applied", () => {
    const empty = emptyProductionOutputSeries();
    assert.equal(empty.length, productionOutputSlots().length);
    assert.ok(empty.every((p) => p.planQty === 0 && p.actualQty === 0));
  });
});
