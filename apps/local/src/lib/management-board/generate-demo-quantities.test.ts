import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHIFT_1_SLOTS, SHIFT_2_SLOTS } from "@/lib/constants/management-board";
import { buildSlotIntervals } from "@/lib/management-board/slot-time";
import {
  DEMO_ACTUAL_MAX,
  DEMO_ACTUAL_MIN,
  DEMO_PLAN_QTY,
  DEMO_SIMULATED_ACTUAL_MIN,
  demoActualProfileForLine,
  demoDataConfirmMessage,
  generateDemoQuantities,
  isAcceptableDemoActualWrite,
  isDemoActualQuantityValue,
  isSlotCompletedForDemo,
  nextDemoActualQty,
  randomDemoActualQty,
  shouldShowGenerateDemoData,
  slotEndTimestamp,
  type DemoSlotRow,
} from "./generate-demo-quantities";
import { getSlotFieldLabel } from "@/lib/constants/management-board";

/** Deterministic LCG so profile behavior is testable without flaking. */
function seededRandomInt(seed: number): (min: number, max: number) => number {
  let state = seed >>> 0;
  return (min, max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + (state % (max - min + 1));
  };
}

function completedActuals(
  result: ReturnType<typeof generateDemoQuantities>,
): number[] {
  return [...result.shift1Slots, ...result.shift2Slots]
    .map((row) => row.actualQty)
    .filter((value): value is number => typeof value === "number");
}

function meanAbsStep(values: number[]): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < values.length; i += 1) {
    sum += Math.abs(values[i]! - values[i - 1]!);
  }
  return sum / (values.length - 1);
}

function populationVariance(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
}

function emptyRow(overrides: Partial<DemoSlotRow> = {}): DemoSlotRow {
  return {
    planQty: "",
    actualQty: "",
    defectiveQty: 3,
    reason: "keep-me",
    hotMelt: "OK",
    ...overrides,
  };
}

function boardRows(count: number, overrides: Partial<DemoSlotRow> = {}): DemoSlotRow[] {
  return Array.from({ length: count }, () => emptyRow(overrides));
}

describe("shouldShowGenerateDemoData", () => {
  it("is available in edit mode and hidden in view / read-only", () => {
    assert.equal(shouldShowGenerateDemoData(false), true);
    assert.equal(shouldShowGenerateDemoData(true), false);
  });
});

describe("demoDataConfirmMessage", () => {
  it("warns that Plan Qty and eligible Actual Qty will change before Save", () => {
    const message = demoDataConfirmMessage();
    assert.match(message, /Plan Qty/i);
    assert.match(message, /45/);
    assert.match(message, /Actual Qty/i);
    assert.match(message, /Save Changes/);
  });
});

describe("randomDemoActualQty", () => {
  it("always returns an integer in 36–45 inclusive", () => {
    for (let min = DEMO_ACTUAL_MIN; min <= DEMO_ACTUAL_MAX; min += 1) {
      assert.equal(randomDemoActualQty(() => min), min);
    }
    for (let i = 0; i < 200; i += 1) {
      const value = randomDemoActualQty();
      assert.ok(Number.isInteger(value));
      assert.ok(value >= DEMO_ACTUAL_MIN && value <= DEMO_ACTUAL_MAX);
    }
  });
});

describe("slotEndTimestamp / isSlotCompletedForDemo", () => {
  it("uses Asia/Manila production-day start and midnight-crossing ends", () => {
    const day = "2026-09-24";
    const shift2 = buildSlotIntervals(SHIFT_2_SLOTS);
    const slot2100 = shift2.find((slot) => slot.label === "21:00-22:00")!;
    const slot2200 = shift2.find((slot) => slot.label === "22:00-22:30")!;
    const overnight = shift2.find((slot) => slot.label === "23:30-00:00")!;
    const last = shift2.find((slot) => slot.label === "5:00-6:00")!;

    assert.equal(
      slotEndTimestamp(day, slot2100.endMin).toISOString(),
      new Date("2026-09-24T22:00:00+08:00").toISOString(),
    );
    assert.equal(
      slotEndTimestamp(day, overnight.endMin).toISOString(),
      new Date("2026-09-25T00:00:00+08:00").toISOString(),
    );
    assert.equal(
      slotEndTimestamp(day, last.endMin).toISOString(),
      new Date("2026-09-25T06:00:00+08:00").toISOString(),
    );

    const at2219 = new Date("2026-09-24T22:19:00+08:00");
    assert.equal(isSlotCompletedForDemo(day, slot2100.endMin, at2219), true);
    assert.equal(isSlotCompletedForDemo(day, slot2200.endMin, at2219), false);

    const atExactEnd = new Date("2026-09-24T22:00:00+08:00");
    assert.equal(isSlotCompletedForDemo(day, slot2100.endMin, atExactEnd), true);
    assert.equal(isSlotCompletedForDemo(day, slot2200.endMin, atExactEnd), false);
  });

  it("treats the first 06:15–07:00 slot end correctly after 07:00", () => {
    const day = "2026-09-24";
    const first = buildSlotIntervals(SHIFT_1_SLOTS)[0]!;
    assert.equal(first.label, "6:15-7:00");
    assert.equal(
      isSlotCompletedForDemo(day, first.endMin, new Date("2026-09-24T06:45:00+08:00")),
      false,
    );
    assert.equal(
      isSlotCompletedForDemo(day, first.endMin, new Date("2026-09-24T07:00:00+08:00")),
      true,
    );
  });
});

describe("generateDemoQuantities", () => {
  it("sets Plan Qty to 45 on every shift 1 and shift 2 slot", () => {
    const result = generateDemoQuantities({
      shift1Slots: boardRows(SHIFT_1_SLOTS.length, { planQty: 10 }),
      shift2Slots: boardRows(SHIFT_2_SLOTS.length, { planQty: 20 }),
      formDate: "2026-09-24",
      now: new Date("2026-09-24T06:00:00+08:00"),
      randomInt: () => 40,
    });
    assert.ok(result.shift1Slots.every((row) => row.planQty === DEMO_PLAN_QTY));
    assert.ok(result.shift2Slots.every((row) => row.planQty === DEMO_PLAN_QTY));
    assert.equal(result.shift1Slots.length, SHIFT_1_SLOTS.length);
    assert.equal(result.shift2Slots.length, SHIFT_2_SLOTS.length);
  });

  it("randomizes completed slots only; leaves in-progress and future Actual Qty alone", () => {
    const shift1 = boardRows(SHIFT_1_SLOTS.length, { actualQty: 11 });
    const shift2 = boardRows(SHIFT_2_SLOTS.length, { actualQty: 22 });
    // Preserve a sentinel on the in-progress 22:00-22:30 slot.
    const slot2200Index = SHIFT_2_SLOTS.indexOf("22:00-22:30");
    shift2[slot2200Index] = emptyRow({ actualQty: 99, defectiveQty: 7 });

    let call = 0;
    const result = generateDemoQuantities({
      shift1Slots: shift1,
      shift2Slots: shift2,
      formDate: "2026-09-24",
      now: new Date("2026-09-24T22:19:00+08:00"),
      randomInt: () => 36 + (call++ % 10),
    });

    const shift2Intervals = buildSlotIntervals(SHIFT_2_SLOTS);
    result.shift2Slots.forEach((row, index) => {
      const completed = isSlotCompletedForDemo(
        "2026-09-24",
        shift2Intervals[index]!.endMin,
        new Date("2026-09-24T22:19:00+08:00"),
      );
      if (completed) {
        assert.ok(
          typeof row.actualQty === "number" &&
            row.actualQty >= DEMO_ACTUAL_MIN &&
            row.actualQty <= DEMO_ACTUAL_MAX,
          SHIFT_2_SLOTS[index],
        );
      } else {
        assert.equal(row.actualQty, shift2[index]!.actualQty, SHIFT_2_SLOTS[index]);
      }
    });
    assert.equal(result.shift2Slots[slot2200Index]!.actualQty, 99);

    const shift1Intervals = buildSlotIntervals(SHIFT_1_SLOTS);
    assert.ok(
      result.shift1Slots.every((row, index) => {
        const completed = isSlotCompletedForDemo(
          "2026-09-24",
          shift1Intervals[index]!.endMin,
          new Date("2026-09-24T22:19:00+08:00"),
        );
        return completed
          ? typeof row.actualQty === "number"
          : row.actualQty === 11;
      }),
    );
  });

  it("does not change defective qty or unrelated slot fields", () => {
    const result = generateDemoQuantities({
      shift1Slots: boardRows(SHIFT_1_SLOTS.length, {
        defectiveQty: 5,
        reason: "delay",
        hotMelt: "Refill",
        actualQty: 1,
      }),
      shift2Slots: boardRows(SHIFT_2_SLOTS.length, {
        defectiveQty: 2,
        reason: "ok",
        hotMelt: "",
      }),
      formDate: "2026-09-24",
      now: new Date("2026-09-24T22:19:00+08:00"),
      randomInt: () => 40,
    });
    assert.ok(result.shift1Slots.every((row) => row.defectiveQty === 5 && row.reason === "delay"));
    assert.ok(result.shift2Slots.every((row) => row.defectiveQty === 2 && row.reason === "ok"));
  });

  it("fills all Actual Qty when the board's production day is fully in the past", () => {
    const result = generateDemoQuantities({
      shift1Slots: boardRows(SHIFT_1_SLOTS.length, { actualQty: "" }),
      shift2Slots: boardRows(SHIFT_2_SLOTS.length, { actualQty: "" }),
      formDate: "2026-09-20",
      now: new Date("2026-09-24T10:00:00+08:00"),
      randomInt: () => 42,
    });
    assert.ok(result.shift1Slots.every((row) => row.actualQty === 42));
    assert.ok(result.shift2Slots.every((row) => row.actualQty === 42));
  });

  it("leaves all Actual Qty unchanged before the first slot ends on a future board day", () => {
    const result = generateDemoQuantities({
      shift1Slots: boardRows(SHIFT_1_SLOTS.length, { actualQty: 5 }),
      shift2Slots: boardRows(SHIFT_2_SLOTS.length, { actualQty: 6 }),
      formDate: "2026-09-30",
      now: new Date("2026-09-24T22:19:00+08:00"),
      randomInt: () => 40,
    });
    assert.ok(result.shift1Slots.every((row) => row.planQty === 45 && row.actualQty === 5));
    assert.ok(result.shift2Slots.every((row) => row.planQty === 45 && row.actualQty === 6));
  });

  it("re-rolling only re-randomizes eligible Actual Qty and keeps Plan at 45", () => {
    const first = generateDemoQuantities({
      shift1Slots: boardRows(SHIFT_1_SLOTS.length),
      shift2Slots: boardRows(SHIFT_2_SLOTS.length),
      formDate: "2026-09-24",
      now: new Date("2026-09-24T22:19:00+08:00"),
      randomInt: () => 36,
    });
    const second = generateDemoQuantities({
      shift1Slots: first.shift1Slots,
      shift2Slots: first.shift2Slots,
      formDate: "2026-09-24",
      now: new Date("2026-09-24T22:19:00+08:00"),
      randomInt: () => 45,
    });
    assert.ok(second.shift1Slots.every((row) => row.planQty === 45));
    const idx = SHIFT_2_SLOTS.indexOf("21:00-22:00");
    assert.equal(first.shift2Slots[idx]!.actualQty, 36);
    assert.equal(second.shift2Slots[idx]!.actualQty, 45);
    const futureIdx = SHIFT_2_SLOTS.indexOf("22:00-22:30");
    assert.equal(second.shift2Slots[futureIdx]!.actualQty, first.shift2Slots[futureIdx]!.actualQty);
  });

  it("returns new slot arrays without mutating the input (no implicit persist)", () => {
    const shift1 = boardRows(SHIFT_1_SLOTS.length, { planQty: 1, actualQty: 2 });
    const shift2 = boardRows(SHIFT_2_SLOTS.length, { planQty: 3, actualQty: 4 });
    const originalPlan = shift1[0]!.planQty;
    const result = generateDemoQuantities({
      shift1Slots: shift1,
      shift2Slots: shift2,
      formDate: "2026-09-24",
      now: new Date("2026-09-24T12:00:00+08:00"),
      randomInt: () => 40,
    });
    assert.notEqual(result.shift1Slots, shift1);
    assert.equal(shift1[0]!.planQty, originalPlan);
    assert.equal(result.shift1Slots[0]!.planQty, 45);
    assert.ok(result.generatedActualSlotLabels.includes("6:15-7:00"));
    assert.ok(!result.generatedActualSlotLabels.includes("13:15-14:00"));
  });
});

describe("demoActualProfileForLine / nextDemoActualQty", () => {
  it("maps Assembly Lines 2 and 3 to distinct profiles", () => {
    assert.equal(demoActualProfileForLine("1"), "default");
    assert.equal(demoActualProfileForLine("2"), "steady");
    assert.equal(demoActualProfileForLine("3"), "variable");
    assert.equal(demoActualProfileForLine(null), "default");
  });

  it("keeps default draws in 36–45 and simulated profiles in 0–45", () => {
    let previous: number | null = null;
    const defaultRng = seededRandomInt(99);
    for (let i = 0; i < 80; i += 1) {
      const value = nextDemoActualQty({
        profile: "default",
        previous,
        randomInt: defaultRng,
      });
      assert.ok(value >= DEMO_ACTUAL_MIN && value <= DEMO_ACTUAL_MAX);
      previous = value;
    }
    for (const profile of ["steady", "variable"] as const) {
      previous = null;
      const randomInt = seededRandomInt(99);
      for (let i = 0; i < 80; i += 1) {
        const value = nextDemoActualQty({ profile, previous, randomInt });
        assert.ok(value >= DEMO_SIMULATED_ACTUAL_MIN && value <= DEMO_ACTUAL_MAX);
        previous = value;
      }
    }
  });
});

describe("line-specific Actual profiles", () => {
  const day = "2026-09-20";
  const now = new Date("2026-09-24T10:00:00+08:00");

  it("produces non-identical Line 2 and Line 3 sequences in the 0–45 range", () => {
    const steady = completedActuals(
      generateDemoQuantities({
        shift1Slots: boardRows(SHIFT_1_SLOTS.length),
        shift2Slots: boardRows(SHIFT_2_SLOTS.length),
        formDate: day,
        now,
        randomInt: seededRandomInt(42),
        actualProfile: "steady",
      }),
    );
    const variable = completedActuals(
      generateDemoQuantities({
        shift1Slots: boardRows(SHIFT_1_SLOTS.length),
        shift2Slots: boardRows(SHIFT_2_SLOTS.length),
        formDate: day,
        now,
        randomInt: seededRandomInt(42),
        actualProfile: "variable",
      }),
    );
    assert.ok(steady.length >= 10);
    assert.equal(steady.length, variable.length);
    assert.notDeepEqual(steady, variable);
    assert.ok(steady.every((v) => v >= DEMO_SIMULATED_ACTUAL_MIN && v <= DEMO_ACTUAL_MAX));
    assert.ok(variable.every((v) => v >= DEMO_SIMULATED_ACTUAL_MIN && v <= DEMO_ACTUAL_MAX));
    // Variable profile can leave the old 36–45 band.
    assert.ok(variable.some((v) => v < DEMO_ACTUAL_MIN));
  });

  it("keeps Line 2 steadier than Line 3 across completed slots", () => {
    const seeds = [7, 11, 19, 29, 41, 53, 67, 83];
    let steadySteps = 0;
    let variableSteps = 0;
    let steadyVar = 0;
    let variableVar = 0;
    let sawLowVariable = false;
    for (const seed of seeds) {
      const steady = completedActuals(
        generateDemoQuantities({
          shift1Slots: boardRows(SHIFT_1_SLOTS.length),
          shift2Slots: boardRows(SHIFT_2_SLOTS.length),
          formDate: day,
          now,
          randomInt: seededRandomInt(seed),
          actualProfile: "steady",
        }),
      );
      const variable = completedActuals(
        generateDemoQuantities({
          shift1Slots: boardRows(SHIFT_1_SLOTS.length),
          shift2Slots: boardRows(SHIFT_2_SLOTS.length),
          formDate: day,
          now,
          randomInt: seededRandomInt(seed),
          actualProfile: "variable",
        }),
      );
      steadySteps += meanAbsStep(steady);
      variableSteps += meanAbsStep(variable);
      steadyVar += populationVariance(steady);
      variableVar += populationVariance(variable);
      if (variable.some((v) => v <= 15)) sawLowVariable = true;
    }
    assert.ok(
      steadySteps < variableSteps,
      `expected steady mean step ${steadySteps} < variable ${variableSteps}`,
    );
    assert.ok(
      steadyVar < variableVar,
      `expected steady variance ${steadyVar} < variable ${variableVar}`,
    );
    assert.ok(sawLowVariable, "Line 3 should produce occasional low-output hours");
  });
});

describe("isAcceptableDemoActualWrite", () => {
  it("accepts demo-range Actual Qty (0–45) only for completed slots", () => {
    const label = getSlotFieldLabel("21:00-22:00", "Actual Quantity");
    const now = new Date("2026-09-24T22:19:00+08:00");
    assert.equal(isDemoActualQuantityValue("0"), true);
    assert.equal(isDemoActualQuantityValue("20"), true);
    assert.equal(isDemoActualQuantityValue("40"), true);
    assert.equal(isDemoActualQuantityValue("999"), false);
    assert.equal(
      isAcceptableDemoActualWrite({
        fieldLabel: label,
        value: "40",
        productionDayKey: "2026-09-24",
        now,
      }),
      true,
    );
    assert.equal(
      isAcceptableDemoActualWrite({
        fieldLabel: label,
        value: "12",
        productionDayKey: "2026-09-24",
        now,
      }),
      true,
    );
    assert.equal(
      isAcceptableDemoActualWrite({
        fieldLabel: getSlotFieldLabel("22:00-22:30", "Actual Quantity"),
        value: "40",
        productionDayKey: "2026-09-24",
        now,
      }),
      false,
    );
    assert.equal(
      isAcceptableDemoActualWrite({
        fieldLabel: label,
        value: "46",
        productionDayKey: "2026-09-24",
        now,
      }),
      false,
    );
  });
});
