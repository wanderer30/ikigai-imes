import { getProductionDayKey } from "@mes/shared";
import {
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
  type SlotFieldKey,
} from "@/lib/constants/management-board";
import {
  buildSlotIntervals,
  type SlotInterval,
} from "@/lib/management-board/slot-time";

/** Demo plan quantity applied to every hourly slot. */
export const DEMO_PLAN_QTY = 45;

/** Inclusive Actual Qty max for every demo profile. */
export const DEMO_ACTUAL_MAX = 45;

/**
 * Inclusive floor for default/uniform demo Actual (single-board form & Line 1
 * empty-slot fill). Lines 2–3 use {@link DEMO_SIMULATED_ACTUAL_MIN} instead.
 */
export const DEMO_ACTUAL_MIN = 36;

/** Inclusive floor for Assembly Lines 2–3 simulated Actual Qty. */
export const DEMO_SIMULATED_ACTUAL_MIN = 0;

const ALL_SLOT_LABELS = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS] as readonly string[];
const SLOT_INTERVAL_BY_LABEL = new Map(
  buildSlotIntervals(ALL_SLOT_LABELS).map((interval) => [interval.label, interval]),
);

const CONFIRM_MESSAGE =
  "This will set Plan Qty to 45 for every hourly slot and replace Actual Qty on slots that have already ended with a random value between 36 and 45. In-progress and future slots keep their current Actual Qty. Generated values stay on this form until you click Save Changes.";

const MULTI_LINE_CONFIRM_MESSAGE =
  "This will update all three Production Management Boards (Assembly Lines 1, 2, and 3) for today's production day immediately. Plan Qty will be set to 45 on every hourly slot. Eligible completed-slot Actual Qty on Lines 2 and 3 may be replaced with a simulated whole number from 0 through 45. Line 1 Actual Qty that already has a value is preserved when a Raspberry Pi counter is associated with that line. Cancel performs no writes.";

export function demoDataConfirmMessage(): string {
  return CONFIRM_MESSAGE;
}

/** Confirmation for the Assembly multi-line generator that persists immediately. */
export function multiLineDemoDataConfirmMessage(): string {
  return MULTI_LINE_CONFIRM_MESSAGE;
}

/** True when the board UI allows editing (hidden entirely in view / read-only). */
export function shouldShowGenerateDemoData(fieldsReadOnly: boolean): boolean {
  return !fieldsReadOnly;
}

export type DemoSlotRow = {
  planQty?: number | "" | null;
  actualQty?: number | "" | null;
  defectiveQty?: number | "" | null;
  reason?: string;
  hotMelt?: string;
};

function defaultRandomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Random whole Actual Qty in 36–45 inclusive. */
export function randomDemoActualQty(
  randomInt: (min: number, max: number) => number = defaultRandomInt,
): number {
  return randomInt(DEMO_ACTUAL_MIN, DEMO_ACTUAL_MAX);
}

/**
 * Hourly Actual shape for multi-line demo:
 * - `default` — independent uniform draws (Line 1 empty-slot fill / single-board form)
 * - `steady` — small fluctuations around a high baseline (Assembly Line 2)
 * - `variable` — larger swings, slow hours, and recovery (Assembly Line 3)
 */
export type DemoActualProfile = "default" | "steady" | "variable";

export function demoActualProfileForLine(
  lineKey: string | null | undefined,
): DemoActualProfile {
  if (lineKey === "2") return "steady";
  if (lineKey === "3") return "variable";
  return "default";
}

function clampSimulatedDemoActual(value: number): number {
  return Math.min(
    DEMO_ACTUAL_MAX,
    Math.max(DEMO_SIMULATED_ACTUAL_MIN, Math.round(value)),
  );
}

/**
 * Next completed-slot Actual Qty for a line profile. `previous` is the last
 * generated Actual on this board (null for the first completed slot written).
 * Steady/variable profiles stay in 0–45; default stays in 36–45.
 */
export function nextDemoActualQty(input: {
  profile: DemoActualProfile;
  previous: number | null;
  randomInt: (min: number, max: number) => number;
}): number {
  const { profile, previous, randomInt } = input;
  if (profile === "default") {
    return randomDemoActualQty(randomInt);
  }

  if (profile === "steady") {
    // Moderate baseline with small hour-to-hour moves.
    if (previous === null) return randomInt(30, 40);
    const roll = randomInt(1, 12);
    let next: number;
    if (roll === 1) {
      // Occasional slower hour (still usually mid-range).
      next = previous + randomInt(-8, -2);
    } else if (roll <= 10) {
      next = previous + randomInt(-2, 2);
    } else {
      next = previous + randomInt(0, 3);
    }
    return clampSimulatedDemoActual(next);
  }

  // variable — wider swings, low-output hours, and recovery toward plan.
  if (previous === null) return randomInt(18, 40);
  const roll = randomInt(1, 10);
  let next: number;
  if (previous <= 18 && roll <= 6) {
    next = previous + randomInt(8, 22);
  } else if (roll <= 3) {
    // Noticeable low-output hour; may reach near zero.
    next = randomInt(0, 15);
  } else if (roll <= 7) {
    next = previous + randomInt(-12, 12);
  } else {
    next = previous + randomInt(2, 10);
  }
  return clampSimulatedDemoActual(next);
}

/**
 * Absolute end instant of a slot on a production day (Asia/Manila 06:00 start).
 * `endMin` is minutes from production-day start (same as {@link SlotInterval.endMin}).
 */
export function slotEndTimestamp(productionDayKey: string, endMin: number): Date {
  const dayStart = new Date(`${productionDayKey}T06:00:00+08:00`);
  return new Date(dayStart.getTime() + endMin * 60_000);
}

/** Slot has ended when its end instant is at or before `now`. */
export function isSlotCompletedForDemo(
  productionDayKey: string,
  endMin: number,
  now: Date,
): boolean {
  return slotEndTimestamp(productionDayKey, endMin).getTime() <= now.getTime();
}

/**
 * Whole-number Actual Qty the server will accept as a demo write (0–45).
 * Default/uniform generation still draws 36–45; Lines 2–3 may use the full band.
 */
export function isDemoActualQuantityValue(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const value = Number(trimmed);
  return value >= DEMO_SIMULATED_ACTUAL_MIN && value <= DEMO_ACTUAL_MAX;
}

/** Slot label from a PMB field label like `21:00-22:00 — Actual Quantity`. */
export function slotLabelFromFieldLabel(
  fieldLabel: string,
  field: SlotFieldKey = "Actual Quantity",
): string | null {
  const suffix = ` — ${field}`;
  if (!fieldLabel.endsWith(suffix)) return null;
  const slotLabel = fieldLabel.slice(0, -suffix.length);
  return SLOT_INTERVAL_BY_LABEL.has(slotLabel) ? slotLabel : null;
}

/**
 * Server-safe gate for persisting a generated Actual Qty: value must be in the
 * demo range and the slot must already have ended on the board's production day.
 * Not a client flag — forged values outside this shape are still rejected.
 */
export function isAcceptableDemoActualWrite(input: {
  fieldLabel: string;
  value: string;
  productionDayKey: string | null | undefined;
  now?: Date;
}): boolean {
  const slotLabel = slotLabelFromFieldLabel(input.fieldLabel, "Actual Quantity");
  if (!slotLabel) return false;
  if (!isDemoActualQuantityValue(input.value)) return false;
  const dayKey = (input.productionDayKey ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  const interval = SLOT_INTERVAL_BY_LABEL.get(slotLabel);
  if (!interval) return false;
  return isSlotCompletedForDemo(dayKey, interval.endMin, input.now ?? new Date());
}

export function resolveProductionDayKey(formDate: string | undefined, now: Date): string {
  const trimmed = formDate?.trim() ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return getProductionDayKey(now);
}

function applyShiftDemo(
  rows: DemoSlotRow[],
  intervals: SlotInterval[],
  productionDayKey: string,
  now: Date,
  randomInt: (min: number, max: number) => number,
  profile: DemoActualProfile,
  state: { previous: number | null },
  generatedSlotLabels: string[],
): DemoSlotRow[] {
  return rows.map((row, index) => {
    const interval = intervals[index];
    const next: DemoSlotRow = { ...row, planQty: DEMO_PLAN_QTY };
    if (
      interval &&
      isSlotCompletedForDemo(productionDayKey, interval.endMin, now)
    ) {
      next.actualQty = nextDemoActualQty({
        profile,
        previous: state.previous,
        randomInt,
      });
      state.previous = typeof next.actualQty === "number" ? next.actualQty : state.previous;
      generatedSlotLabels.push(interval.label);
    }
    return next;
  });
}

export type GenerateDemoQuantitiesResult<T extends DemoSlotRow> = {
  shift1Slots: T[];
  shift2Slots: T[];
  /** Slot labels whose Actual Qty was randomized (completed slots only). */
  generatedActualSlotLabels: string[];
};

/**
 * Sets Plan Qty to 45 on every slot. Randomizes Actual Qty only for slots whose
 * end timestamp (Manila production day) is at or before `now`. Leaves defective
 * qty, reasons, and other fields unchanged. Does not persist.
 * Optional `actualProfile` shapes Line 2 (steady) vs Line 3 (variable) sequences.
 */
export function generateDemoQuantities<T extends DemoSlotRow>(input: {
  shift1Slots: T[];
  shift2Slots: T[];
  /** Board Date field (YYYY-MM-DD); falls back to today's production day. */
  formDate?: string;
  now?: Date;
  randomInt?: (min: number, max: number) => number;
  actualProfile?: DemoActualProfile;
}): GenerateDemoQuantitiesResult<T> {
  const now = input.now ?? new Date();
  const productionDayKey = resolveProductionDayKey(input.formDate, now);
  const randomInt = input.randomInt ?? defaultRandomInt;
  const profile = input.actualProfile ?? "default";
  const shift1Intervals = buildSlotIntervals(SHIFT_1_SLOTS);
  const shift2Intervals = buildSlotIntervals(SHIFT_2_SLOTS);
  const generatedActualSlotLabels: string[] = [];
  const state = { previous: null as number | null };

  return {
    shift1Slots: applyShiftDemo(
      input.shift1Slots,
      shift1Intervals,
      productionDayKey,
      now,
      randomInt,
      profile,
      state,
      generatedActualSlotLabels,
    ) as T[],
    shift2Slots: applyShiftDemo(
      input.shift2Slots,
      shift2Intervals,
      productionDayKey,
      now,
      randomInt,
      profile,
      state,
      generatedActualSlotLabels,
    ) as T[],
    generatedActualSlotLabels,
  };
}

/** Field ids for Actual Quantity cells the demo generator randomized. */
export function demoActualFieldIdsForSlots(
  slotLabels: readonly string[],
  fieldIdByLabel: Map<string, string>,
): Set<string> {
  const ids = new Set<string>();
  for (const slot of slotLabels) {
    const id = fieldIdByLabel.get(getSlotFieldLabel(slot, "Actual Quantity"));
    if (id) ids.add(id);
  }
  return ids;
}
