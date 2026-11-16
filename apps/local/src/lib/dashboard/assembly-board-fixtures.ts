/**
 * SAMPLE data for the dev-only /dashboard/preview route. Never used by the live
 * dashboard; no database access. Rows go through the real buildAssemblyBoardLayout.
 */
import { UserRole } from "@prisma/client";
import { AUDIT_ACTION_LABELS } from "@/lib/constants/audit-actions";
import {
  HEADER_FIELD_LABELS,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import type {
  ActivityItem,
  CounterActivityItem,
  LiveDashboardStats,
  ProductionCounterItem,
} from "@/lib/services/dashboard.service";
import { buildAssemblyBoardLayout, type AssemblyBoardRow } from "./assembly-board-layout";

/** Thursday 24 Sep 2026, 19:20:26 Asia/Manila — the reference screenshot's moment. */
export const SAMPLE_NOW = new Date("2026-09-24T11:20:26Z");
/** Matches the live dashboard's fixed three Assembly Line slots. */
export const SAMPLE_MAX_LINES = 3;

const SAMPLE_DAY = "2026-09-24";
const SAMPLE_PART_NO = "K2V";

/** Minutes of each night-shift slot elapsed at SAMPLE_NOW: 18:00-19:00 done, 20 min into 19:00-20:00. */
const SHIFT_2_ELAPSED_MINUTES = [60, 20];
const CURRENT_SLOT = SHIFT_2_SLOTS[1];

/** Relative output rate by slot index; unlisted slots run at 1. */
type Pace = Partial<Record<number, number>>;

/** Slower first hour while the line warms up. */
const STARTUP_PACE: Pace = { 0: 0.8 };

type LineSpec = {
  name: string;
  shift1: { plan: number; actual: number; scrap: number };
  shift2: { plan: number; actual: number; scrap: number };
  /** Day-shift rate profile; shapes the trend curve without changing the totals. */
  shift1Pace?: Pace;
  /** Monday–Wednesday end-of-day actuals. */
  pastDays: [number, number, number];
};

/**
 * Canonical short keys so sample rows fill the live dashboard's fixed
 * Assembly Line 1–3 slots (non-standard keys like LINE-AH* are omitted there).
 * Totals match the reference picture (Total Plan 3000, Total Output 1377, Total Scrap 2).
 */
const LINE_SPECS: LineSpec[] = [
  { name: "1", shift1: { plan: 500, actual: 425, scrap: 0 }, shift2: { plan: 500, actual: 50, scrap: 0 }, shift1Pace: { 0: 0.8, 11: 0.85 }, pastDays: [960, 985, 990] },
  { name: "2", shift1: { plan: 500, actual: 450, scrap: 1 }, shift2: { plan: 500, actual: 47, scrap: 1 }, shift1Pace: { 0: 0.9 }, pastDays: [955, 990, 995] },
  // Stoppage 13:15-15:00 explains the lower day-shift output.
  { name: "3", shift1: { plan: 500, actual: 350, scrap: 0 }, shift2: { plan: 500, actual: 55, scrap: 0 }, shift1Pace: { 0: 0.8, 7: 0.15, 8: 0.35 }, pastDays: [965, 980, 985] },
];

function deviceCode(spec: LineSpec): string {
  return `PI-L${spec.name}-01`;
}

/** Length of a "H:MM-H:MM" slot in minutes; slots may cross midnight. */
export function slotMinutes(slot: string): number {
  const [start, end] = slot.split("-").map((time) => {
    const [h, m] = time.split(":").map(Number);
    return h! * 60 + m!;
  });
  return (end! - start! + 24 * 60) % (24 * 60);
}

/** Splits `total` in proportion to `weights`, keeping the exact total (largest remainder). */
function apportion(total: number, weights: number[]): number[] {
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  if (weightSum === 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / weightSum);
  const result = exact.map(Math.floor);
  let remainder = total - result.reduce((sum, n) => sum + n, 0);
  const byFraction = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of byFraction) {
    if (remainder <= 0) break;
    result[index]! += 1;
    remainder -= 1;
  }
  return result;
}

/**
 * Per-slot Plan / Plan Sum / Actual / Actual Sum for one shift. Hourly plan follows
 * slot length; Plan Sum and Actual Sum are the cumulative PMB columns the trend uses.
 */
function shiftValues(
  slots: readonly string[],
  figures: LineSpec["shift1"],
  workedMinutes: number[],
  pace: Pace,
): Record<string, string> {
  const values: Record<string, string> = {};
  const plans = apportion(figures.plan, slots.map(slotMinutes));
  const actuals = apportion(
    figures.actual,
    workedMinutes.map((minutes, i) => minutes * (pace[i] ?? 1)),
  );
  let planRunning = 0;
  let actualRunning = 0;
  slots.forEach((slot, i) => {
    planRunning += plans[i]!;
    values[getSlotFieldLabel(slot, "Plan Quantity")] = String(plans[i]);
    values[getSlotFieldLabel(slot, "Plan Sum")] = String(planRunning);
    if (i < workedMinutes.length) {
      actualRunning += actuals[i]!;
      values[getSlotFieldLabel(slot, "Actual Quantity")] = String(actuals[i]);
      values[getSlotFieldLabel(slot, "Actual Sum")] = String(actualRunning);
    }
  });
  values[getSlotFieldLabel(slots[0]!, "Defective Qty")] = String(figures.scrap);
  return values;
}

function row(
  id: string,
  owner: string,
  dayKey: string,
  line: string,
  values: Record<string, string>,
): AssemblyBoardRow {
  return {
    id,
    createdBy: owner,
    createdAt: new Date(`${dayKey}T00:00:00Z`),
    productionDayKey: dayKey,
    productionLineKey: line,
    lifecycleStatus: "ACTIVE",
    values: Object.entries({
      [HEADER_FIELD_LABELS.date]: dayKey,
      [HEADER_FIELD_LABELS.lineNo]: line,
      [HEADER_FIELD_LABELS.partNo]: SAMPLE_PART_NO,
      ...values,
    }).map(([label, value]) => ({ value, field: { label } })),
  };
}

function sampleRows(specs: LineSpec[]): AssemblyBoardRow[] {
  const past = ["2026-09-21", "2026-09-22", "2026-09-23"];
  return specs.flatMap((spec, index) => {
    const owner = `sample-owner-${index + 1}`;
    const today = row(`sample-${index + 1}`, owner, SAMPLE_DAY, spec.name, {
      ...shiftValues(
        SHIFT_1_SLOTS,
        spec.shift1,
        SHIFT_1_SLOTS.map(slotMinutes),
        spec.shift1Pace ?? STARTUP_PACE,
      ),
      ...shiftValues(SHIFT_2_SLOTS, spec.shift2, SHIFT_2_ELAPSED_MINUTES, STARTUP_PACE),
    });
    const previous = past.map((dayKey, d) =>
      row(`sample-${index + 1}-${dayKey}`, owner, dayKey, spec.name, {
        [getSlotFieldLabel(SHIFT_1_SLOTS[0], "Actual Quantity")]: String(spec.pastDays[d]),
      }),
    );
    return [today, ...previous];
  });
}

/** Clamp `?lines=` to 0–SAMPLE_MAX_LINES; default 3 (the reference picture). */
export function parseSampleLineCount(raw: string | undefined): number {
  const n = raw === undefined ? 3 : Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return 3;
  return Math.min(Math.max(n, 0), SAMPLE_MAX_LINES);
}

/** Seconds between successive button presses, newest first (uneven, as on a real line). */
const PRESS_GAPS_SECONDS = [14, 23, 19, 31, 17, 26, 38, 21, 29, 24];

/** The ten most recent counter events, newest first, all in the current night-shift slot. */
function sampleCounterActivity(specs: LineSpec[]): CounterActivityItem[] {
  if (specs.length === 0) return [];
  let secondsAgo = 0;
  return PRESS_GAPS_SECONDS.map((gap, i) => {
    secondsAgo += gap;
    // Interleaves lines without a strict round-robin; with up to ten lines, every line appears.
    const lineIndex = (i + Math.floor(i / specs.length)) % specs.length;
    const spec = specs[lineIndex]!;
    return {
      id: `sample-event-${i + 1}`,
      timestamp: new Date(SAMPLE_NOW.getTime() - secondsAgo * 1000),
      deviceCode: deviceCode(spec),
      deviceName: `Sample counter ${spec.name}`,
      acceptedQuantity: 1,
      slotLabel: CURRENT_SLOT,
      submissionId: `sample-${lineIndex + 1}`,
    };
  });
}

function sampleCounters(
  specs: LineSpec[],
  activity: CounterActivityItem[],
): ProductionCounterItem[] {
  return specs.map((spec, index) => {
    const code = deviceCode(spec);
    const lastSeenAt = activity.find((event) => event.deviceCode === code)?.timestamp ?? null;
    return {
      id: `sample-device-${index + 1}`,
      deviceCode: code,
      name: `Sample counter ${spec.name}`,
      lineCode: spec.name,
      lastSeenAt,
      // Every sample event is well inside the live 15-minute "Receiving Data" window.
      statusKind: lastSeenAt ? ("receiving" as const) : ("none" as const),
      actualQty: spec.shift1.actual + spec.shift2.actual,
    };
  });
}

type FormUpdateSpec = {
  /** Manila wall-clock time on SAMPLE_DAY. */
  at: string;
  user: string;
  role: UserRole;
  action: keyof typeof AUDIT_ACTION_LABELS;
  form: string;
  /** Only shown when the preview includes this line (index into LINE_SPECS). */
  line?: number;
};

const MANAGEMENT_BOARD = "Production Management Board";
const PCR_ASSEMBLY = "Production Control Record (Assembly)";
const DEFECT_LOSS_REPORT = "Production Daily Defect Loss Report";

/** Newest first, spread across the production day. */
const FORM_UPDATES: FormUpdateSpec[] = [
  { at: "19:12", user: "Line Leader 2", role: UserRole.STANDARD_USER, action: "SUBMISSION_UPDATED", form: MANAGEMENT_BOARD, line: 1 },
  { at: "18:47", user: "Line Leader 1", role: UserRole.STANDARD_USER, action: "SUBMISSION_UPDATED", form: MANAGEMENT_BOARD, line: 0 },
  { at: "18:06", user: "Shift Supervisor", role: UserRole.ADMIN, action: "SUBMISSION_CREATED", form: PCR_ASSEMBLY },
  { at: "17:54", user: "QC Inspector", role: UserRole.STANDARD_USER, action: "SUBMISSION_CREATED", form: DEFECT_LOSS_REPORT },
  { at: "15:18", user: "Line Leader 3", role: UserRole.STANDARD_USER, action: "SUBMISSION_UPDATED", form: MANAGEMENT_BOARD, line: 2 },
  { at: "14:05", user: "Shift Supervisor", role: UserRole.ADMIN, action: "SUBMISSION_STATUS_CHANGED", form: PCR_ASSEMBLY },
  { at: "12:10", user: "QC Inspector", role: UserRole.STANDARD_USER, action: "FORM_DRAFT_SAVED", form: DEFECT_LOSS_REPORT },
  { at: "09:32", user: "Line Leader 1", role: UserRole.STANDARD_USER, action: "SUBMISSION_UPDATED", form: MANAGEMENT_BOARD, line: 0 },
  { at: "06:24", user: "Shift Supervisor", role: UserRole.ADMIN, action: "SUBMISSION_CREATED", form: PCR_ASSEMBLY },
];

/** Same "<action label> — <entity>" message shape the live audit feed produces. */
function sampleFormActivity(lineCount: number): ActivityItem[] {
  return FORM_UPDATES.filter((update) => update.line === undefined || update.line < lineCount).map(
    (update, i) => ({
      id: `sample-form-${i + 1}`,
      timestamp: new Date(`${SAMPLE_DAY}T${update.at}:00+08:00`),
      userName: update.user,
      userRole: update.role,
      message: `${AUDIT_ACTION_LABELS[update.action]} — ${update.form}`,
    }),
  );
}

export function buildSampleDashboardStats(lineCount: number): LiveDashboardStats {
  const specs = LINE_SPECS.slice(0, lineCount);
  const assemblyBoard = buildAssemblyBoardLayout(sampleRows(specs), SAMPLE_NOW);
  const counterActivity = sampleCounterActivity(specs);

  return {
    plannedQty: assemblyBoard.summary.planQty,
    actualQty: assemblyBoard.summary.actualQty,
    defectiveQty: assemblyBoard.summary.scrapQty,
    productionOutputSeries: [],
    productionCounters: sampleCounters(specs, counterActivity),
    counterActivity,
    formActivity: sampleFormActivity(specs.length),
    assemblyBoard,
    lastUpdated: SAMPLE_NOW,
  };
}
