import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import {
  DEMO_ACTUAL_MAX,
  DEMO_PLAN_QTY,
  DEMO_SIMULATED_ACTUAL_MIN,
  multiLineDemoDataConfirmMessage,
} from "@/lib/management-board/generate-demo-quantities";
import {
  buildDemoIncoming,
  shouldWriteDemoActual,
} from "@/lib/services/generate-demo-all-lines.service";

const DAY = "2026-10-02";
const actualLabel = getSlotFieldLabel("6:15-7:00", "Actual Quantity");
const ALL_SLOTS = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS];

function fieldCatalog(): Array<{ id: string; label: string }> {
  const fields: Array<{ id: string; label: string }> = [];
  for (const slot of ALL_SLOTS) {
    fields.push({
      id: `plan-${slot}`,
      label: getSlotFieldLabel(slot, "Plan Quantity"),
    });
    fields.push({
      id: `actual-${slot}`,
      label: getSlotFieldLabel(slot, "Actual Quantity"),
    });
  }
  return fields;
}

describe("shouldWriteDemoActual", () => {
  it("allows demo-shaped Actual on completed empty slots", () => {
    assert.equal(
      shouldWriteDemoActual({
        fieldLabel: actualLabel,
        value: "40",
        stored: "",
        productionDayKey: DAY,
        protectNonEmptyActual: true,
        now: new Date("2026-10-02T08:00:00+08:00"),
      }),
      true,
    );
  });

  it("preserves non-empty Actual when Pi protection is on", () => {
    assert.equal(
      shouldWriteDemoActual({
        fieldLabel: actualLabel,
        value: "40",
        stored: "12",
        productionDayKey: DAY,
        protectNonEmptyActual: true,
        now: new Date("2026-10-02T08:00:00+08:00"),
      }),
      false,
    );
  });

  it("rejects out-of-range Actual even without protection", () => {
    assert.equal(
      shouldWriteDemoActual({
        fieldLabel: actualLabel,
        value: "99",
        stored: "",
        productionDayKey: DAY,
        protectNonEmptyActual: false,
        now: new Date("2026-10-02T08:00:00+08:00"),
      }),
      false,
    );
  });
});

describe("buildDemoIncoming", () => {
  const fields = fieldCatalog();
  const idByLabel = new Map(fields.map((f) => [f.label, f.id]));

  it("sets Plan Qty to 45 on every hourly slot", () => {
    const incoming = buildDemoIncoming({
      fields,
      storedByLabel: new Map(),
      productionDayKey: DAY,
      protectNonEmptyActual: false,
      now: new Date("2026-10-02T08:00:00+08:00"),
    });
    const byId = new Map(incoming.map((row) => [row.fieldId, row.value]));
    for (const slot of ALL_SLOTS) {
      assert.equal(byId.get(idByLabel.get(getSlotFieldLabel(slot, "Plan Quantity"))!), String(DEMO_PLAN_QTY));
    }
  });

  it("writes Actual only for completed slots in 0–45 without Pi protection", () => {
    const now = new Date("2026-10-02T08:00:00+08:00");
    const incoming = buildDemoIncoming({
      fields,
      storedByLabel: new Map(),
      productionDayKey: DAY,
      protectNonEmptyActual: false,
      lineKey: "2",
      now,
    });
    const byId = new Map(incoming.map((row) => [row.fieldId, row.value]));
    // 6:15-7:00 ended; 7:00-8:00 ends at 08:00 so completed; 8:15-9:00 still future/in-progress.
    assert.match(byId.get(idByLabel.get(getSlotFieldLabel("6:15-7:00", "Actual Quantity"))!) ?? "", /^\d+$/);
    assert.match(byId.get(idByLabel.get(getSlotFieldLabel("7:00-8:00", "Actual Quantity"))!) ?? "", /^\d+$/);
    assert.equal(byId.has(idByLabel.get(getSlotFieldLabel("8:15-9:00", "Actual Quantity"))!), false);

    for (const [fieldId, value] of byId) {
      if (!fieldId.startsWith("actual-")) continue;
      const n = Number(value);
      assert.ok(n >= DEMO_SIMULATED_ACTUAL_MIN && n <= DEMO_ACTUAL_MAX);
    }
  });

  it("gives Lines 2 and 3 non-identical Actual sequences under the same RNG seed", () => {
    const now = new Date("2026-10-02T18:00:00+08:00");
    const makeRng = (seed: number) => {
      let state = seed >>> 0;
      return (min: number, max: number) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return min + (state % (max - min + 1));
      };
    };
    const line2 = buildDemoIncoming({
      fields,
      storedByLabel: new Map(),
      productionDayKey: DAY,
      protectNonEmptyActual: false,
      lineKey: "2",
      now,
      randomInt: makeRng(99),
    });
    const line3 = buildDemoIncoming({
      fields,
      storedByLabel: new Map(),
      productionDayKey: DAY,
      protectNonEmptyActual: false,
      lineKey: "3",
      now,
      randomInt: makeRng(99),
    });
    const actuals = (incoming: typeof line2) =>
      incoming
        .filter((row) => row.fieldId.startsWith("actual-"))
        .map((row) => row.value);
    assert.notDeepEqual(actuals(line2), actuals(line3));
  });

  it("does not overwrite non-empty Actual when Line 1 protection is on", () => {
    const storedByLabel = new Map([
      [getSlotFieldLabel("6:15-7:00", "Actual Quantity"), "12"],
    ]);
    const incoming = buildDemoIncoming({
      fields,
      storedByLabel,
      productionDayKey: DAY,
      protectNonEmptyActual: true,
      now: new Date("2026-10-02T08:00:00+08:00"),
    });
    const byId = new Map(incoming.map((row) => [row.fieldId, row.value]));
    assert.equal(
      byId.has(idByLabel.get(getSlotFieldLabel("6:15-7:00", "Actual Quantity"))!),
      false,
    );
    // Empty completed slots still receive demo Actual (Lines 2/3 path uses protect=false).
    assert.match(
      byId.get(idByLabel.get(getSlotFieldLabel("7:00-8:00", "Actual Quantity"))!) ?? "",
      /^\d+$/,
    );
  });

  it("leaves in-progress and future Actual unchanged on a second run", () => {
    const now = new Date("2026-10-02T08:30:00+08:00");
    const storedByLabel = new Map([
      [getSlotFieldLabel("8:15-9:00", "Actual Quantity"), "99"],
      [getSlotFieldLabel("9:00-10:00", "Actual Quantity"), "1"],
    ]);
    const incoming = buildDemoIncoming({
      fields,
      storedByLabel,
      productionDayKey: DAY,
      protectNonEmptyActual: false,
      now,
    });
    const byId = new Map(incoming.map((row) => [row.fieldId, row.value]));
    assert.equal(byId.has(idByLabel.get(getSlotFieldLabel("8:15-9:00", "Actual Quantity"))!), false);
    assert.equal(byId.has(idByLabel.get(getSlotFieldLabel("9:00-10:00", "Actual Quantity"))!), false);
  });
});

describe("multiLineDemoDataConfirmMessage", () => {
  it("states that all three PMBs are updated immediately with 0–45 simulated Actuals", () => {
    const message = multiLineDemoDataConfirmMessage();
    assert.match(message, /all three/i);
    assert.match(message, /immediately/i);
    assert.match(message, /0 through 45/);
    assert.match(message, /Cancel performs no writes/i);
  });
});
