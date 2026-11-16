import {
  getProductionDayKey,
  getProductionWallClock,
  parseQuantityValue,
} from "@mes/shared";
import {
  compareBoardPreference,
  compareLineKeys,
  selectCanonicalBoardsByLine,
} from "@/lib/assembly/shared-records";
import {
  STANDARD_ASSEMBLY_LINES,
  toStandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import {
  canonicalProductionLineKey,
  dashboardLineLabel,
} from "@/lib/dashboard/assembly-line-label";
import { distinctRawLineKeys } from "@/lib/assembly/shared-records";
import {
  HEADER_FIELD_LABELS,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
  type SlotFieldKey,
} from "@/lib/constants/management-board";
import {
  buildSlotIntervals,
  clockToProductionDayMinutes,
} from "@/lib/management-board/slot-time";

/** Management Board row as read by the dashboard (values limited to ASSEMBLY_BOARD_VALUE_LABELS). */
export type AssemblyBoardRow = {
  id: string;
  createdBy: string;
  createdAt: Date;
  updatedAt?: Date;
  productionDayKey: string | null;
  productionLineKey: string | null;
  lifecycleStatus?: string | null;
  values: Array<{ value: string | null; field: { label: string } }>;
};

export type ShiftFigures = {
  planQty: number;
  actualQty: number;
  scrapQty: number;
  /** Rounded actual / plan × 100; 0 when plan is 0. */
  percent: number;
};

export type AssemblyLineTile = {
  key: string;
  lineLabel: string;
  partNo: string | null;
  shift1: ShiftFigures;
  shift2: ShiftFigures;
};

export type AssemblyTrendMetric = "plan" | "output" | "good" | "scrap";

export type AssemblyTrendSeries = {
  key: string;
  label: string;
  /** Groups series controls by production line (same key as the line tile). */
  lineKey: string;
  lineLabel: string;
  /**
   * Output and good are solid; plan is dashed; scrap is dotted.
   * Plan is null on slots with no Plan Sum (no zero placeholder line).
   */
  role: AssemblyTrendMetric;
  /**
   * Plan is PMB Plan Sum where that cell is set (null when blank — no
   * fill-forward). Output is PMB Actual Sum (cumulative). Scrap is the
   * running Defective Qty total. Good is output − scrap. Output / good /
   * scrap are null before the slot starts; plan may still show a future
   * slot when that slot already has Plan Sum entered in advance.
   */
  values: Array<number | null>;
};

export type AssemblyShiftTrend = {
  title: string;
  slotLabels: string[];
  series: AssemblyTrendSeries[];
};

export const WEEKDAY_LABELS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

export type AssemblyWeekBar = {
  dayKey: string;
  weekday: (typeof WEEKDAY_LABELS)[number] | "SUNDAY";
  /** Null for production days after today. */
  actualQty: number | null;
  isToday: boolean;
};

export type AssemblyBoardLayout = {
  productionDayKey: string;
  summary: ShiftFigures;
  lines: AssemblyLineTile[];
  /** Monday–Saturday of the production week. */
  week: AssemblyWeekBar[];
  /** The week's Sunday, shown separately, only once it has a board (null otherwise). */
  sunday?: AssemblyWeekBar | null;
  trends: { shift1: AssemblyShiftTrend; shift2: AssemblyShiftTrend };
};

const TILE_SLOT_FIELDS = [
  "Plan Quantity",
  "Plan Sum",
  "Actual Quantity",
  "Actual Sum",
  "Defective Qty",
] as const satisfies readonly SlotFieldKey[];

/** Only these SubmissionValue labels are loaded for the board. */
export const ASSEMBLY_BOARD_VALUE_LABELS: string[] = [
  HEADER_FIELD_LABELS.date,
  HEADER_FIELD_LABELS.lineNo,
  HEADER_FIELD_LABELS.partNo,
  HEADER_FIELD_LABELS.partName,
  ...[...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS].flatMap((slot) =>
    TILE_SLOT_FIELDS.map((field) => getSlotFieldLabel(slot, field)),
  ),
];

/** Line columns per shift row; a shift always shows at least this many boxes. */
export const LINE_COLUMNS = 3;

export type LineSlot =
  | { kind: "line"; line: AssemblyLineTile }
  | { kind: "unassigned"; key: string };

/**
 * Every real line, then "Unassigned" placeholders only up to one full row
 * (LINE_COLUMNS). With more lines, incomplete trailing rows stay blank.
 */
export function buildLineSlots(lines: AssemblyLineTile[]): LineSlot[] {
  const slots: LineSlot[] = lines.map((line) => ({ kind: "line", line }));
  for (let index = lines.length; index < LINE_COLUMNS; index += 1) {
    slots.push({ kind: "unassigned", key: `unassigned-${index}` });
  }
  return slots;
}

/** Rows per shift; both shifts use the same count. */
export function lineGridRows(lineCount: number): number {
  return Math.max(1, Math.ceil(lineCount / LINE_COLUMNS));
}

/** Empty cells at the end of the last row (never filled with placeholders). */
export function lineGridBlankCells(lineCount: number): number {
  return lineCount <= LINE_COLUMNS ? 0 : lineGridRows(lineCount) * LINE_COLUMNS - lineCount;
}

/** Height a shift block adds beyond its first row: (rows - 1) rows plus their gaps. */
export function lineGridExtraRowsPx(blockHeightPx: number, rows: number, gapPx: number): number {
  if (rows <= 1 || blockHeightPx <= 0) return 0;
  const rowHeight = (blockHeightPx - (rows - 1) * gapPx) / rows;
  return Math.max(0, blockHeightPx - rowHeight);
}

/**
 * Warn only when the extra line rows are part of the dashboard's vertical overflow.
 * Overflow with a single row (a short screen) is ordinary scrolling, not a line-capacity issue.
 */
export function shouldWarnLineCapacity({
  rows,
  overflowPx,
  extraRowsPx,
}: {
  rows: number;
  overflowPx: number;
  extraRowsPx: number;
}): boolean {
  return rows > 1 && Math.min(overflowPx, extraRowsPx) > 1;
}

function trimmedOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function valueMap(row: AssemblyBoardRow): Map<string, string | null> {
  const map = new Map<string, string | null>();
  for (const entry of row.values) {
    map.set(entry.field.label, entry.value);
  }
  return map;
}

function percentOf(actual: number, plan: number): number {
  return plan > 0 ? Math.round((actual / plan) * 100) : 0;
}

function emptyFigures(): ShiftFigures {
  return { planQty: 0, actualQty: 0, scrapQty: 0, percent: 0 };
}

function withPercent(figures: ShiftFigures): ShiftFigures {
  return { ...figures, percent: percentOf(figures.actualQty, figures.planQty) };
}

function addFigures(a: ShiftFigures, b: ShiftFigures): ShiftFigures {
  return withPercent({
    planQty: a.planQty + b.planQty,
    actualQty: a.actualQty + b.actualQty,
    scrapQty: a.scrapQty + b.scrapQty,
    percent: 0,
  });
}

function shiftFigures(
  byLabel: Map<string, string | null>,
  slots: readonly string[],
): ShiftFigures {
  const figures = emptyFigures();
  for (const slot of slots) {
    figures.planQty += parseQuantityValue(byLabel.get(getSlotFieldLabel(slot, "Plan Quantity")));
    figures.actualQty += parseQuantityValue(
      byLabel.get(getSlotFieldLabel(slot, "Actual Quantity")),
    );
    figures.scrapQty += parseQuantityValue(byLabel.get(getSlotFieldLabel(slot, "Defective Qty")));
  }
  return withPercent(figures);
}

/**
 * Per-slot cumulative from a PMB Sum column. A blank cell keeps the previous
 * running total (does not re-sum hourly Plan/Actual Quantity).
 * Used for Actual Sum (OUTPUT); PLAN uses {@link shiftPlanTrendValues} instead.
 */
function shiftSumCumulative(
  byLabel: Map<string, string | null>,
  slots: readonly string[],
  field: "Plan Sum" | "Actual Sum",
): number[] {
  let running = 0;
  return slots.map((slot) => {
    const raw = byLabel.get(getSlotFieldLabel(slot, field));
    if (raw != null && raw.trim() !== "") {
      running = parseQuantityValue(raw);
    }
    return running;
  });
}

/**
 * Production Trend PLAN points: emit the stored Plan Sum for slots that have
 * one; blank cells are null (no carry-forward, no zero line for an empty shift).
 */
function shiftPlanTrendValues(
  byLabel: Map<string, string | null>,
  slots: readonly string[],
): Array<number | null> {
  return slots.map((slot) => {
    const raw = byLabel.get(getSlotFieldLabel(slot, "Plan Sum"));
    if (raw == null || raw.trim() === "") return null;
    return parseQuantityValue(raw);
  });
}

/** Running Defective Qty total for the same slots as the cumulative output series. */
function shiftScrapCumulative(
  byLabel: Map<string, string | null>,
  slots: readonly string[],
): number[] {
  let running = 0;
  return slots.map((slot) => {
    running += parseQuantityValue(byLabel.get(getSlotFieldLabel(slot, "Defective Qty")));
    return running;
  });
}

/**
 * One shared board per production line for `dayKey`, whoever created it:
 * keyed over legacy, ACTIVE over ARCHIVED, then latest `updatedAt`
 * (same rule as the Assembly page and the Pi path).
 */
export function selectCanonicalBoards(
  rows: AssemblyBoardRow[],
  dayKey: string,
): AssemblyBoardRow[] {
  return selectCanonicalBoardsByLine(rows, dayKey);
}

/**
 * Display label for one board before the rest of the day's lines are known.
 * `buildAssemblyBoardLayout` replaces it once every line key is present, so a
 * null line and a stored key "1" are not both named Assembly Line 1.
 * Grouping never uses this label.
 */
export function boardLineLabel(row: AssemblyBoardRow): string {
  return dashboardLineLabel(row.productionLineKey, [row.productionLineKey]);
}

/** Stored line key for a tile key produced by this layout. */
export function lineKeyFromTileKey(tileKey: string): string | null {
  if (tileKey === DEFAULT_GROUP_KEY) return null;
  const prefix = "line:";
  return tileKey.startsWith(prefix) ? tileKey.slice(prefix.length) : tileKey;
}

function shiftDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return date.toISOString().slice(0, 10);
}

/** Monday–Saturday production-day keys of the week containing `dayKey`. */
export function productionWeekDayKeys(dayKey: string): string[] {
  const [y, m, d] = dayKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  return WEEKDAY_LABELS.map((_, index) => shiftDayKey(dayKey, index - mondayOffset));
}

/** Sunday after the Monday–Saturday week of `dayKey` (a Sunday maps to itself). */
export function productionWeekSundayKey(dayKey: string): string {
  return shiftDayKey(productionWeekDayKeys(dayKey)[0]!, 6);
}

/** Day keys the dashboard loads: Monday–Saturday plus that week's Sunday, so today is always included. */
export function assemblyBoardDayKeys(dayKey: string): string[] {
  return [...productionWeekDayKeys(dayKey), productionWeekSundayKey(dayKey)];
}

type LineGroup = {
  /** Canonical productionLineKey (null = default line); same key as line selection and board lookup. */
  lineKey: string | null;
  key: string;
  label: string;
  /** True when multiple distinct stored keys canonicalize here — do not display either. */
  ambiguous: boolean;
  boards: Array<{ row: AssemblyBoardRow; byLabel: Map<string, string | null> }>;
};

const DEFAULT_GROUP_KEY = "default";

function groupByLine(boards: AssemblyBoardRow[], dayKey: string): LineGroup[] {
  const groups = new Map<string, LineGroup>();
  for (const row of boards) {
    const lineKey = canonicalProductionLineKey(row.productionLineKey);
    const key = lineKey === null ? DEFAULT_GROUP_KEY : `line:${lineKey}`;
    const group = groups.get(key) ?? {
      lineKey,
      key,
      label: boardLineLabel(row),
      ambiguous: false,
      boards: [],
    };
    group.boards.push({ row, byLabel: valueMap(row) });
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.boards.length > 1) {
      const rawKeys = distinctRawLineKeys(group.boards.map((entry) => entry.row));
      if (rawKeys.length > 1) {
        // Ambiguous identity: keep the slot empty rather than merging.
        group.ambiguous = true;
        group.boards = [];
        continue;
      }
      const preferred = [...group.boards]
        .map((entry) => entry.row)
        .sort((a, b) => compareBoardPreference(a, b, dayKey))[0]!;
      group.boards = [{ row: preferred, byLabel: valueMap(preferred) }];
    }
  }
  return [...groups.values()].sort((a, b) => compareLineKeys(a.lineKey, b.lineKey));
}

/**
 * Exactly three dashboard line tiles for Assembly Lines 1–3. Non-standard
 * historical boards remain in the database but are not shown in these slots.
 */
function buildFixedStandardLineTiles(
  groups: LineGroup[],
  presentKeys: Array<string | null | undefined>,
): AssemblyLineTile[] {
  const byStandard = new Map<string, LineGroup>();
  for (const group of groups) {
    const standard = toStandardAssemblyLineKey(group.lineKey);
    if (!standard || group.ambiguous) continue;
    byStandard.set(standard, group);
  }
  return STANDARD_ASSEMBLY_LINES.map((line) => {
    const group = byStandard.get(line.lineKey);
    if (!group || group.boards.length === 0) {
      return {
        key: `line:${line.lineKey}`,
        lineLabel: line.label,
        partNo: null,
        shift1: emptyFigures(),
        shift2: emptyFigures(),
      };
    }
    let shift1 = emptyFigures();
    let shift2 = emptyFigures();
    for (const board of group.boards) {
      shift1 = addFigures(shift1, shiftFigures(board.byLabel, SHIFT_1_SLOTS));
      shift2 = addFigures(shift2, shiftFigures(board.byLabel, SHIFT_2_SLOTS));
    }
    return {
      key: `line:${line.lineKey}`,
      lineLabel: dashboardLineLabel(line.lineKey, presentKeys),
      partNo: firstHeader(group, HEADER_FIELD_LABELS.partNo),
      shift1,
      shift2,
    };
  });
}

function firstHeader(group: LineGroup, label: string): string | null {
  for (const board of group.boards) {
    const value = trimmedOrNull(board.byLabel.get(label));
    if (value) return value;
  }
  return null;
}

function visibleSlotCount(slots: readonly string[], nowMinutes: number | null): number {
  if (nowMinutes === null) return slots.length;
  return buildSlotIntervals(slots).filter((slot) => slot.startMin <= nowMinutes).length;
}

type TrendLineSource = {
  key: string;
  label: string;
  partNo: string | null;
  boards: LineGroup["boards"];
};

/**
 * Same lines as the shift cards, then empty Assembly Line N placeholders up to
 * LINE_COLUMNS so controls stay aligned with ASSEMBLY LINE 1–3. Empty sources
 * contribute zeros / nulls only — no invented production quantities.
 */
export function buildTrendLineSources(
  lines: AssemblyLineTile[],
  groups: LineGroup[],
): TrendLineSource[] {
  const byKey = new Map(groups.map((group) => [group.key, group]));
  const sources: TrendLineSource[] = lines.map((line) => {
    const group = byKey.get(line.key);
    return {
      key: line.key,
      label: line.lineLabel,
      partNo: line.partNo,
      boards: group?.boards ?? [],
    };
  });
  for (let index = sources.length; index < LINE_COLUMNS; index += 1) {
    sources.push({
      key: `unassigned-${index}`,
      label: `Assembly Line ${index + 1}`,
      partNo: null,
      boards: [],
    });
  }
  return sources;
}

function buildShiftTrend(
  sources: TrendLineSource[],
  slots: readonly string[],
  shiftName: "1st Shift" | "2nd Shift",
  nowMinutes: number | null,
): AssemblyShiftTrend {
  const withBoards = sources.filter((source) => source.boards.length > 0);
  const partNos = withBoards.map((source) => source.partNo);
  const distinctPartNos = new Set(partNos.filter((p): p is string => p !== null));
  const sharedPartNo =
    withBoards.length > 0 && distinctPartNos.size === 1 && partNos.every((p) => p !== null)
      ? [...distinctPartNos][0]!
      : null;

  let prefix = sharedPartNo;
  if (!prefix && distinctPartNos.size === 0 && withBoards.length > 0) {
    const partNames = withBoards.map((source) => {
      for (const board of source.boards) {
        const value = trimmedOrNull(board.byLabel.get(HEADER_FIELD_LABELS.partName));
        if (value) return value;
      }
      return null;
    });
    const distinctNames = new Set(partNames.filter((p): p is string => p !== null));
    if (distinctNames.size === 1 && partNames.every((p) => p !== null)) {
      prefix = [...distinctNames][0]!;
    }
  }

  const labelWithPart = distinctPartNos.size > 1;
  const visible = visibleSlotCount(slots, nowMinutes);

  return {
    title: prefix ? `${prefix}_${shiftName}` : shiftName,
    slotLabels: [...slots],
    series: sources.flatMap((source) => {
      const outputTotals = new Array<number>(slots.length).fill(0);
      const scrapTotals = new Array<number>(slots.length).fill(0);
      const planTotals: Array<number | null> = slots.map(() => null);
      for (const board of source.boards) {
        shiftSumCumulative(board.byLabel, slots, "Actual Sum").forEach((value, i) => {
          outputTotals[i] = outputTotals[i]! + value;
        });
        shiftScrapCumulative(board.byLabel, slots).forEach((value, i) => {
          scrapTotals[i] = scrapTotals[i]! + value;
        });
        shiftPlanTrendValues(board.byLabel, slots).forEach((value, i) => {
          if (value === null) return;
          planTotals[i] = (planTotals[i] ?? 0) + value;
        });
      }
      const base =
        labelWithPart && source.partNo ? `${source.label} · ${source.partNo}` : source.label;
      const outputValues = outputTotals.map((value, i) => (i < visible ? value : null));
      const scrapValues = scrapTotals.map((value, i) => (i < visible ? value : null));
      const goodValues = outputValues.map((output, i) =>
        output === null ? null : output - scrapTotals[i]!,
      );
      // PLAN: null where Plan Sum is blank (no fill-forward / no all-zero line).
      // Keep points on future slots that already have Plan Sum so plans entered
      // in advance still appear (unlike OUTPUT's time cutoff).
      const metrics: Array<{ role: AssemblyTrendMetric; values: Array<number | null> }> = [
        { role: "plan", values: planTotals },
        { role: "output", values: outputValues },
        { role: "good", values: goodValues },
        { role: "scrap", values: scrapValues },
      ];
      return metrics.map(({ role, values }) => ({
        key: role === "output" ? source.key : `${source.key}:${role}`,
        lineKey: source.key,
        lineLabel: source.label,
        role,
        label: `${base} ${role.toUpperCase()}`,
        values,
      }));
    }),
  };
}

function dayActualTotal(boards: AssemblyBoardRow[]): number {
  let total = 0;
  for (const row of boards) {
    const byLabel = valueMap(row);
    total += shiftFigures(byLabel, SHIFT_1_SLOTS).actualQty;
    total += shiftFigures(byLabel, SHIFT_2_SLOTS).actualQty;
  }
  return total;
}

/**
 * Build the assembly board from Management Board rows covering the current
 * production day and the Monday–Saturday production week around it. Today's
 * tiles and summary always use today's boards, including on a Sunday; the
 * week's Sunday gets its own bar once it has a board.
 * Quantities come only from board slot fields; device rows and
 * ProductionCountEvent rows are never added, so each accepted count is used once.
 * Lines of active devices with no board today get a zero tile (nothing is stored).
 */
export function buildAssemblyBoardLayout(
  rows: AssemblyBoardRow[],
  now: Date = new Date(),
  { deviceLineKeys = [] }: { deviceLineKeys?: Array<string | null | undefined> } = {},
): AssemblyBoardLayout {
  const productionDayKey = getProductionDayKey(now);
  const todayBoards = selectCanonicalBoards(rows, productionDayKey);
  const groups = groupByLine(todayBoards, productionDayKey);
  const presentKeys = [
    ...STANDARD_ASSEMBLY_LINES.map((line) => line.lineKey),
    ...groups.map((group) => group.lineKey),
    ...deviceLineKeys,
  ];
  for (const group of groups) {
    group.label = dashboardLineLabel(group.lineKey, presentKeys);
  }

  // Fixed three assembly-line slots only; device-only / non-standard keys stay out of the grid.
  const lines = buildFixedStandardLineTiles(groups, presentKeys);

  const summary = lines.reduce(
    (acc, line) => addFigures(addFigures(acc, line.shift1), line.shift2),
    emptyFigures(),
  );

  const week: AssemblyWeekBar[] = productionWeekDayKeys(productionDayKey).map(
    (dayKey, index) => {
      const isToday = dayKey === productionDayKey;
      let actualQty: number | null;
      if (isToday) {
        actualQty = summary.actualQty;
      } else if (dayKey > productionDayKey) {
        actualQty = null;
      } else {
        actualQty = dayActualTotal(selectCanonicalBoards(rows, dayKey));
      }
      return { dayKey, weekday: WEEKDAY_LABELS[index]!, actualQty, isToday };
    },
  );

  const sundayKey = productionWeekSundayKey(productionDayKey);
  const sundayBoards = sundayKey <= productionDayKey ? selectCanonicalBoards(rows, sundayKey) : [];
  const sunday: AssemblyWeekBar | null =
    sundayBoards.length > 0
      ? {
          dayKey: sundayKey,
          weekday: "SUNDAY",
          actualQty: sundayKey === productionDayKey ? summary.actualQty : dayActualTotal(sundayBoards),
          isToday: sundayKey === productionDayKey,
        }
      : null;

  const wall = getProductionWallClock(now);
  const nowMinutes = clockToProductionDayMinutes(wall.hour, wall.minute);
  // Trend sources use the same three fixed line identities (empty boards → zeros / nulls).
  const trendGroups = lines.map((line) => {
    const standard = toStandardAssemblyLineKey(lineKeyFromTileKey(line.key));
    const group = groups.find(
      (entry) => toStandardAssemblyLineKey(entry.lineKey) === standard && !entry.ambiguous,
    );
    return (
      group ?? {
        lineKey: standard,
        key: line.key,
        label: line.lineLabel,
        ambiguous: false,
        boards: [] as LineGroup["boards"],
      }
    );
  });
  const trendSources = buildTrendLineSources(lines, trendGroups);

  return {
    productionDayKey,
    summary,
    lines,
    week,
    sunday,
    trends: {
      shift1: buildShiftTrend(trendSources, SHIFT_1_SLOTS, "1st Shift", nowMinutes),
      shift2: buildShiftTrend(trendSources, SHIFT_2_SLOTS, "2nd Shift", nowMinutes),
    },
  };
}

/** Runtime shape check for live-poll payloads from an older or newer server. */
export function isAssemblyBoardLayout(value: unknown): value is AssemblyBoardLayout {
  if (!value || typeof value !== "object") return false;
  const layout = value as Partial<AssemblyBoardLayout>;
  return (
    typeof layout.productionDayKey === "string" &&
    !!layout.summary &&
    Array.isArray(layout.lines) &&
    Array.isArray(layout.week) &&
    !!layout.trends?.shift1 &&
    !!layout.trends?.shift2
  );
}
