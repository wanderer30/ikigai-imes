import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  COUNTER_ACTUAL_LABEL,
  formatCount,
  formatManilaClock,
  relativeTimeText,
} from "@/components/dashboard/board-format";
import { getSlotFieldLabel } from "@/lib/constants/management-board";
import {
  LINE_COLUMNS,
  assemblyBoardDayKeys,
  buildAssemblyBoardLayout,
  buildLineSlots,
  lineGridBlankCells,
  lineGridExtraRowsPx,
  lineGridRows,
  shouldWarnLineCapacity,
  productionWeekDayKeys,
  productionWeekSundayKey,
  selectCanonicalBoards,
  type AssemblyBoardRow,
} from "./assembly-board-layout";

// Thursday 24 Sep 2026, 19:20:26 Asia/Manila.
const NOW = new Date("2026-09-24T11:20:26Z");
const DAY = "2026-09-24";

let seq = 0;

function board(opts: {
  owner?: string;
  createdAt?: string;
  dayKey?: string | null;
  lineKey?: string | null;
  lifecycle?: "ACTIVE" | "ARCHIVED";
  values?: Record<string, string | null>;
}): AssemblyBoardRow {
  seq += 1;
  return {
    id: `b${seq}`,
    createdBy: opts.owner ?? "user-1",
    createdAt: new Date(opts.createdAt ?? "2026-09-23T22:30:00Z"),
    productionDayKey: opts.dayKey === undefined ? DAY : opts.dayKey,
    productionLineKey:
      opts.lineKey !== undefined
        ? opts.lineKey
        : opts.values?.["Line No."] != null
          ? String(opts.values["Line No."])
          : "1",
    lifecycleStatus: opts.lifecycle ?? "ACTIVE",
    values: Object.entries(opts.values ?? {}).map(([label, value]) => ({
      value,
      field: { label },
    })),
  };
}

const slot = getSlotFieldLabel;

describe("buildAssemblyBoardLayout", () => {
  it("counts a board fed by two devices once", () => {
    // Both Pis write into the owner's single active board; only board values are read.
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            "Line No.": "1",
            [slot("6:15-7:00", "Actual Quantity")]: "7",
            [slot("7:00-8:00", "Actual Quantity")]: "5",
          },
        }),
      ],
      NOW,
    );
    assert.equal(layout.lines.length, 3);
    assert.equal(layout.summary.actualQty, 12);
    assert.equal(layout.lines[0]!.shift1.actualQty, 12);
  });

  it("returns the board figure even when accepted events accompany the board", () => {
    // A retried event (same deviceId + eventId) was acknowledged as a duplicate and never
    // written to the board; the layout reads board values only.
    const withEvents = {
      ...board({
        values: { "Line No.": "1", [slot("6:15-7:00", "Actual Quantity")]: "3" },
      }),
      productionCountEvents: [
        { deviceId: "d1", eventId: "e1", acceptedQuantity: 3 },
        { deviceId: "d1", eventId: "e1", acceptedQuantity: 3 },
      ],
    };
    const layout = buildAssemblyBoardLayout([withEvents], NOW);
    assert.equal(layout.summary.actualQty, 3);
  });

  it("does not add an older same-day duplicate board (duplicate event copy)", () => {
    const values = {
      "Line No.": "1",
      [slot("6:15-7:00", "Actual Quantity")]: "4",
    };
    const layout = buildAssemblyBoardLayout(
      [
        board({ createdAt: "2026-09-23T22:10:00Z", lifecycle: "ARCHIVED", values }),
        board({ createdAt: "2026-09-23T22:40:00Z", values }),
      ],
      NOW,
    );
    assert.equal(layout.summary.actualQty, 4);
  });

  it("uses the latest createdAt board per owner and line", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          createdAt: "2026-09-23T23:00:00Z",
          lineKey: "1",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "9" },
        }),
        board({
          createdAt: "2026-09-23T22:00:00Z",
          lineKey: "1",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "100" },
        }),
      ],
      NOW,
    );
    assert.equal(layout.summary.actualQty, 9);
  });

  it("counts one shared board per line even when two owners created boards", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          owner: "user-1",
          lineKey: "1",
          createdAt: "2026-09-23T22:30:00Z",
          values: {
            [slot("6:15-7:00", "Plan Quantity")]: "10",
            [slot("6:15-7:00", "Actual Quantity")]: "6",
          },
        }),
        board({
          owner: "user-2",
          lineKey: "1",
          createdAt: "2026-09-23T23:30:00Z",
          values: {
            [slot("6:15-7:00", "Plan Quantity")]: "10",
            [slot("6:15-7:00", "Actual Quantity")]: "8",
          },
        }),
      ],
      NOW,
    );
    assert.equal(layout.lines.length, 3);
    assert.equal(layout.lines[0]!.lineLabel, "Assembly Line 1");
    assert.equal(layout.lines[0]!.shift1.planQty, 10);
    assert.equal(layout.lines[0]!.shift1.actualQty, 8);
    assert.equal(layout.lines[0]!.shift1.percent, 80);
  });

  it("prefers the ACTIVE board over a newer ARCHIVED board on the same line", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          owner: "user-1",
          lineKey: "1",
          createdAt: "2026-09-23T22:30:00Z",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "6" },
        }),
        board({
          owner: "user-2",
          lineKey: "1",
          lifecycle: "ARCHIVED",
          createdAt: "2026-09-23T23:30:00Z",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "8" },
        }),
      ],
      NOW,
    );
    assert.equal(layout.summary.actualQty, 6);
  });

  it("includes a board archived by another line's same-day demote", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          lineKey: "1",
          createdAt: "2026-09-23T23:00:00Z",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "3" },
        }),
        board({
          lineKey: "2",
          lifecycle: "ARCHIVED",
          createdAt: "2026-09-23T22:30:00Z",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "5" },
        }),
      ],
      NOW,
    );
    assert.deepEqual(
      layout.lines.map((l) => [l.lineLabel, l.shift1.actualQty]),
      [
        ["Assembly Line 1", 3],
        ["Assembly Line 2", 5],
        ["Assembly Line 3", 0],
      ],
    );
    assert.equal(layout.summary.actualQty, 8);
  });

  it("groups by the canonical line key, not the Line No. text", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          lineKey: "2",
          values: { "Line No.": "Line 2", [slot("6:15-7:00", "Actual Quantity")]: "4" },
        }),
        board({
          lineKey: "10",
          values: { "Line No.": "2", [slot("6:15-7:00", "Actual Quantity")]: "6" },
        }),
        board({
          lineKey: "1",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "1" },
        }),
      ],
      NOW,
    );
    assert.deepEqual(
      layout.lines.map((l) => [l.lineLabel, l.shift1.actualQty]),
      [
        ["Assembly Line 1", 1],
        ["Assembly Line 2", 4],
        ["Assembly Line 3", 0],
      ],
    );
    assert.equal(new Set(layout.lines.map((l) => l.key)).size, 3);
    // Non-standard key "10" stays in the DB but is not shown in the three slots.
    assert.equal(layout.summary.actualQty, 5);
  });

  it("never merges the default board into a line whose key matches its Line No.", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          lineKey: "1",
          values: { "Line No.": "1", [slot("6:15-7:00", "Actual Quantity")]: "3" },
        }),
        board({
          lineKey: null,
          values: { "Line No.": "1", [slot("6:15-7:00", "Actual Quantity")]: "5" },
        }),
        board({
          lineKey: "2",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "7" },
        }),
      ],
      NOW,
    );
    assert.deepEqual(
      layout.lines.map((l) => [l.lineLabel, l.shift1.actualQty]),
      [
        ["Assembly Line 1", 3],
        ["Assembly Line 2", 7],
        ["Assembly Line 3", 0],
      ],
    );
    // Null-line historical board stays in the DB but is not shown in the three slots.
    assert.equal(layout.summary.actualQty, 10);
    assert.deepEqual(
      layout.trends.shift1.series
        .filter((series) => series.role === "output")
        .map((s) => s.label),
      ["Assembly Line 1 OUTPUT", "Assembly Line 2 OUTPUT", "Assembly Line 3 OUTPUT"],
    );
  });

  it("keeps null-line and non-standard boards out of the three fixed slots", () => {
    const layout = buildAssemblyBoardLayout(
      [board({ lineKey: null }), board({ lineKey: "9" })],
      NOW,
    );
    assert.deepEqual(
      layout.lines.map((l) => l.lineLabel),
      ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"],
    );
    assert.equal(layout.summary.actualQty, 0);
  });

  it("adds a zero tile for an active device line with no board, in line order", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({ lineKey: "1", values: { [slot("6:15-7:00", "Actual Quantity")]: "4" } }),
        board({ lineKey: "3", values: { [slot("6:15-7:00", "Plan Quantity")]: "10" } }),
      ],
      NOW,
      { deviceLineKeys: ["2", " 1 ", null, undefined, "  ", "2"] },
    );
    assert.deepEqual(
      layout.lines.map((l) => [l.key, l.lineLabel, l.shift1.actualQty]),
      [
        ["line:1", "Assembly Line 1", 4],
        ["line:2", "Assembly Line 2", 0],
        ["line:3", "Assembly Line 3", 0],
      ],
    );
    const deviceOnly = layout.lines[1]!;
    assert.equal(deviceOnly.partNo, null);
    assert.deepEqual(deviceOnly.shift1, { planQty: 0, actualQty: 0, scrapQty: 0, percent: 0 });
    assert.deepEqual(deviceOnly.shift2, { planQty: 0, actualQty: 0, scrapQty: 0, percent: 0 });
  });

  it("keeps summary and week board-only when device lines are added", () => {
    const rows = [
      board({
        lineKey: "1",
        values: {
          [slot("6:15-7:00", "Plan Quantity")]: "10",
          [slot("6:15-7:00", "Actual Quantity")]: "5",
        },
      }),
    ];
    const without = buildAssemblyBoardLayout(rows, NOW);
    const withDevices = buildAssemblyBoardLayout(rows, NOW, { deviceLineKeys: ["2", "7"] });
    assert.equal(withDevices.lines.length, 3);
    assert.deepEqual(withDevices.summary, without.summary);
    assert.deepEqual(withDevices.week, without.week);
    const boardOutput = without.trends.shift1.series.find(
      (series) => series.role === "output" && series.lineKey === "line:1",
    )!;
    const deviceOutput = withDevices.trends.shift1.series.find(
      (series) => series.role === "output" && series.lineKey === "line:1",
    )!;
    assert.deepEqual(deviceOutput.values, boardOutput.values);
    assert.deepEqual(
      withDevices.trends.shift1.series
        .filter((series) => series.lineKey === "line:2")
        .map((series) => [series.label, series.values.every((value) => value === 0 || value === null)]),
      [
        ["Assembly Line 2 PLAN", true],
        ["Assembly Line 2 OUTPUT", true],
        ["Assembly Line 2 GOOD", true],
        ["Assembly Line 2 SCRAP", true],
      ],
    );
  });

  it("shows device lines when no board exists yet today", () => {
    const layout = buildAssemblyBoardLayout([], NOW, { deviceLineKeys: ["2", "1"] });
    assert.deepEqual(
      layout.lines.map((l) => l.lineLabel),
      ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"],
    );
    assert.equal(layout.summary.actualQty, 0);
    assert.deepEqual(
      layout.trends.shift1.series.map((series) => series.label),
      [
        "Assembly Line 1 PLAN",
        "Assembly Line 1 OUTPUT",
        "Assembly Line 1 GOOD",
        "Assembly Line 1 SCRAP",
        "Assembly Line 2 PLAN",
        "Assembly Line 2 OUTPUT",
        "Assembly Line 2 GOOD",
        "Assembly Line 2 SCRAP",
        "Assembly Line 3 PLAN",
        "Assembly Line 3 OUTPUT",
        "Assembly Line 3 GOOD",
        "Assembly Line 3 SCRAP",
      ],
    );
    assert.ok(
      layout.trends.shift1.series.every((series) =>
        series.values.every((value) => value === 0 || value === null),
      ),
    );
  });

  it("plots OUTPUT from Actual Sum without adding Actual Quantity again", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Actual Quantity")]: "10",
            [slot("6:15-7:00", "Actual Sum")]: "10",
            [slot("7:00-8:00", "Actual Quantity")]: "5",
            [slot("7:00-8:00", "Actual Sum")]: "15",
          },
        }),
      ],
      NOW,
    );
    assert.equal(layout.summary.actualQty, 15);
    const series = layout.trends.shift1.series.find((item) => item.role === "output")!;
    assert.deepEqual(series.values.slice(0, 3), [10, 15, 15]);
  });

  it("does not rebuild OUTPUT from hourly Actual Quantity when Actual Sum is blank", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Actual Quantity")]: "10",
            [slot("7:00-8:00", "Actual Quantity")]: "5",
          },
        }),
      ],
      NOW,
    );
    assert.equal(layout.summary.actualQty, 15);
    const series = layout.trends.shift1.series.find((item) => item.role === "output")!;
    assert.ok(series.values.every((value) => value === 0 || value === null));
  });

  it("uses Defective Qty as scrap", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Defective Qty")]: "2",
            [slot("19:00-20:00", "Defective Qty")]: "1",
          },
        }),
      ],
      NOW,
    );
    assert.equal(layout.lines[0]!.shift1.scrapQty, 2);
    assert.equal(layout.lines[0]!.shift2.scrapQty, 1);
    assert.equal(layout.summary.scrapQty, 3);
  });

  it("plots GOOD as cumulative OUTPUT minus cumulative SCRAP", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Actual Sum")]: "10",
            [slot("6:15-7:00", "Defective Qty")]: "2",
            [slot("7:00-8:00", "Actual Sum")]: "15",
            [slot("7:00-8:00", "Defective Qty")]: "1",
          },
        }),
      ],
      NOW,
    );
    const output = layout.trends.shift1.series.find((series) => series.role === "output")!;
    const scrap = layout.trends.shift1.series.find((series) => series.role === "scrap")!;
    const good = layout.trends.shift1.series.find((series) => series.role === "good")!;
    assert.deepEqual(output.values.slice(0, 2), [10, 15]);
    assert.deepEqual(scrap.values.slice(0, 2), [2, 3]);
    assert.deepEqual(good.values.slice(0, 2), [8, 12]);
  });

  it("keeps shift 2 OUTPUT and SCRAP independent of shift 1 cumulatives", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Actual Sum")]: "40",
            [slot("6:15-7:00", "Defective Qty")]: "4",
            [slot("7:00-8:00", "Actual Sum")]: "50",
            [slot("7:00-8:00", "Defective Qty")]: "1",
            [slot("18:00-19:00", "Actual Sum")]: "8",
            [slot("18:00-19:00", "Defective Qty")]: "2",
            [slot("19:00-20:00", "Actual Sum")]: "12",
            [slot("19:00-20:00", "Defective Qty")]: "1",
          },
        }),
      ],
      NOW,
    );
    const out1 = layout.trends.shift1.series.find((series) => series.role === "output")!;
    const scrap1 = layout.trends.shift1.series.find((series) => series.role === "scrap")!;
    const out2 = layout.trends.shift2.series.find((series) => series.role === "output")!;
    const scrap2 = layout.trends.shift2.series.find((series) => series.role === "scrap")!;
    const good2 = layout.trends.shift2.series.find((series) => series.role === "good")!;
    assert.deepEqual(out1.values.slice(0, 2), [40, 50]);
    assert.deepEqual(scrap1.values.slice(0, 2), [4, 5]);
    assert.deepEqual(out2.values.slice(0, 2), [8, 12]);
    assert.deepEqual(scrap2.values.slice(0, 2), [2, 3]);
    assert.deepEqual(good2.values.slice(0, 2), [6, 9]);
  });

  it("titles trends with the shared Part No.", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          lineKey: "1",
          values: { "Part No.": "K2V", "Part Name": "Bracket" },
        }),
      ],
      NOW,
    );
    assert.equal(layout.trends.shift1.title, "K2V_1st Shift");
    assert.equal(layout.trends.shift2.title, "K2V_2nd Shift");
    assert.equal(layout.lines[0]!.lineLabel, "Assembly Line 1");
    assert.equal(layout.lines[0]!.partNo, "K2V");
    assert.deepEqual(
      layout.trends.shift1.series.map((s) => s.label),
      [
        "Assembly Line 1 PLAN",
        "Assembly Line 1 OUTPUT",
        "Assembly Line 1 GOOD",
        "Assembly Line 1 SCRAP",
        "Assembly Line 2 PLAN",
        "Assembly Line 2 OUTPUT",
        "Assembly Line 2 GOOD",
        "Assembly Line 2 SCRAP",
        "Assembly Line 3 PLAN",
        "Assembly Line 3 OUTPUT",
        "Assembly Line 3 GOOD",
        "Assembly Line 3 SCRAP",
      ],
    );
    assert.deepEqual(
      layout.trends.shift1.series.map((series) => [series.lineKey, series.lineLabel, series.role]),
      [
        ["line:1", "Assembly Line 1", "plan"],
        ["line:1", "Assembly Line 1", "output"],
        ["line:1", "Assembly Line 1", "good"],
        ["line:1", "Assembly Line 1", "scrap"],
        ["line:2", "Assembly Line 2", "plan"],
        ["line:2", "Assembly Line 2", "output"],
        ["line:2", "Assembly Line 2", "good"],
        ["line:2", "Assembly Line 2", "scrap"],
        ["line:3", "Assembly Line 3", "plan"],
        ["line:3", "Assembly Line 3", "output"],
        ["line:3", "Assembly Line 3", "good"],
        ["line:3", "Assembly Line 3", "scrap"],
      ],
    );
  });

  it("always exposes 12 trend series (3 lines × PLAN/OUTPUT/GOOD/SCRAP) on both shifts", () => {
    const empty = buildAssemblyBoardLayout([], NOW);
    assert.equal(empty.trends.shift1.series.length, 12);
    assert.equal(empty.trends.shift2.series.length, 12);

    const oneLine = buildAssemblyBoardLayout(
      [board({ lineKey: "1", values: { [slot("6:15-7:00", "Actual Quantity")]: "2" } })],
      NOW,
    );
    assert.equal(oneLine.trends.shift1.series.length, 12);
    assert.deepEqual(
      oneLine.trends.shift1.series.map((series) => series.lineLabel),
      [
        "Assembly Line 1",
        "Assembly Line 1",
        "Assembly Line 1",
        "Assembly Line 1",
        "Assembly Line 2",
        "Assembly Line 2",
        "Assembly Line 2",
        "Assembly Line 2",
        "Assembly Line 3",
        "Assembly Line 3",
        "Assembly Line 3",
        "Assembly Line 3",
      ],
    );
    const padOutput = oneLine.trends.shift1.series.find(
      (series) => series.lineKey === "line:2" && series.role === "output",
    )!;
    assert.ok(padOutput.values.every((value) => value === 0 || value === null));
  });

  it("falls back to Part Name, then the bare shift name, and labels mixed Part Nos", () => {
    const byName = buildAssemblyBoardLayout(
      [board({ lineKey: "1", values: { "Part Name": "Bracket" } })],
      NOW,
    );
    assert.equal(byName.trends.shift1.title, "Bracket_1st Shift");

    const mixed = buildAssemblyBoardLayout(
      [
        board({ lineKey: "1", values: { "Part No.": "K2V" } }),
        board({ lineKey: "2", values: { "Part No.": "K3X" } }),
      ],
      NOW,
    );
    assert.equal(mixed.trends.shift1.title, "1st Shift");
    assert.deepEqual(
      mixed.trends.shift1.series.filter((series) => series.role === "output").map((s) => s.label),
      ["Assembly Line 1 · K2V OUTPUT", "Assembly Line 2 · K3X OUTPUT", "Assembly Line 3 OUTPUT"],
    );
  });

  it("reports 0% when plan is 0", () => {
    const layout = buildAssemblyBoardLayout(
      [board({ values: { [slot("6:15-7:00", "Actual Quantity")]: "5" } })],
      NOW,
    );
    assert.equal(layout.summary.planQty, 0);
    assert.equal(layout.summary.percent, 0);
  });

  it("excludes boards from other production days", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          dayKey: "2026-09-23",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "50" },
        }),
      ],
      NOW,
    );
    assert.equal(layout.lines.length, 3);
    assert.equal(layout.summary.actualQty, 0);
  });

  it("fills past weekdays from each day's canonical board and leaves future days empty", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          dayKey: "2026-09-22",
          createdAt: "2026-09-22T01:00:00Z",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "40" },
        }),
        board({
          dayKey: "2026-09-22",
          createdAt: "2026-09-21T23:00:00Z",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "999" },
        }),
        board({ values: { [slot("6:15-7:00", "Actual Quantity")]: "12" } }),
      ],
      NOW,
    );
    assert.deepEqual(
      layout.week.map((d) => [d.weekday, d.actualQty, d.isToday]),
      [
        ["MONDAY", 0, false],
        ["TUESDAY", 40, false],
        ["WEDNESDAY", 0, false],
        ["THURSDAY", 12, true],
        ["FRIDAY", null, false],
        ["SATURDAY", null, false],
      ],
    );
  });

  it("keeps work before 06:00 Manila on the previous production day", () => {
    // Friday 25 Sep 2026, 05:30 Manila → still production day 24 Sep.
    const beforeCutoff = new Date("2026-09-24T21:30:00Z");
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("4:00-5:00", "Actual Quantity")]: "6",
            [slot("4:00-5:00", "Actual Sum")]: "6",
            [slot("5:00-6:00", "Actual Quantity")]: "4",
            [slot("5:00-6:00", "Actual Sum")]: "10",
          },
        }),
      ],
      beforeCutoff,
    );
    assert.equal(layout.productionDayKey, DAY);
    assert.equal(layout.lines[0]!.shift2.actualQty, 10);
    const shift2 = layout.trends.shift2.series.find((series) => series.role === "output")!.values;
    assert.equal(shift2.at(-1), 10);
  });

  it("hides trend points for slots that have not started", () => {
    const layout = buildAssemblyBoardLayout([board({ values: {} })], NOW);
    const output1 = layout.trends.shift1.series.find((series) => series.role === "output")!.values;
    const output2 = layout.trends.shift2.series.find((series) => series.role === "output")!.values;
    const plan1 = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    assert.ok(output1.every((v) => v !== null));
    // 19:20 → 18:00-19:00 and 19:00-20:00 have started.
    assert.equal(output2.filter((v) => v !== null).length, 2);
    assert.ok(plan1.values.every((value) => value === null));
  });

  it("plots PLAN from Plan Sum only on slots where it is entered", () => {
    const layout = buildAssemblyBoardLayout(
      [board({ values: { [slot("12:00-13:00", "Plan Sum")]: "5" } })],
      NOW,
    );
    const plan = layout.trends.shift1.series.find((series) => series.role === "plan");
    const output = layout.trends.shift1.series.find((series) => series.role === "output");
    assert.ok(plan);
    assert.equal(plan.label, "Assembly Line 1 PLAN");
    assert.equal(output?.label, "Assembly Line 1 OUTPUT");
    assert.ok(plan.values.slice(0, 6).every((value) => value === null));
    assert.equal(plan.values[6], 5);
    assert.ok(plan.values.slice(7).every((value) => value === null));
    const plan2 = layout.trends.shift2.series.find((series) => series.role === "plan")!;
    assert.ok(plan2.values.every((value) => value === null));
    assert.deepEqual(
      layout.trends.shift2.series.map((series) => series.label),
      [
        "Assembly Line 1 PLAN",
        "Assembly Line 1 OUTPUT",
        "Assembly Line 1 GOOD",
        "Assembly Line 1 SCRAP",
        "Assembly Line 2 PLAN",
        "Assembly Line 2 OUTPUT",
        "Assembly Line 2 GOOD",
        "Assembly Line 2 SCRAP",
        "Assembly Line 3 PLAN",
        "Assembly Line 3 OUTPUT",
        "Assembly Line 3 GOOD",
        "Assembly Line 3 SCRAP",
      ],
    );
  });

  it("keeps future output slots blank and does not fill blank Plan Sum cells", () => {
    // 12:30 Asia/Manila: 12:00-13:00 has started and 13:15-14:00 has not.
    const at1230 = new Date("2026-09-24T04:30:00Z");
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Actual Sum")]: "2",
            [slot("12:00-13:00", "Plan Sum")]: "5",
            [slot("13:15-14:00", "Plan Sum")]: "",
          },
        }),
      ],
      at1230,
    );
    const plan = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    const output = layout.trends.shift1.series.find((series) => series.role === "output")!;
    assert.ok(output.values.slice(0, 7).every((value) => value !== null));
    assert.ok(output.values.slice(7).every((value) => value === null));
    assert.equal(plan.values[6], 5);
    assert.ok(plan.values.slice(7).every((value) => value === null));
  });

  it("shows Plan Sum entered on a future slot (plans in advance)", () => {
    // 12:30 Asia/Manila: 13:15-14:00 has not started, but Plan Sum is already set.
    const at1230 = new Date("2026-09-24T04:30:00Z");
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("12:00-13:00", "Plan Sum")]: "5",
            [slot("13:15-14:00", "Plan Sum")]: "8",
          },
        }),
      ],
      at1230,
    );
    const plan = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    const output = layout.trends.shift1.series.find((series) => series.role === "output")!;
    assert.ok(output.values.slice(7).every((value) => value === null));
    assert.equal(plan.values[6], 5);
    assert.equal(plan.values[7], 8);
  });

  it("does not carry shift 1 Plan Sum into shift 2", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("12:00-13:00", "Plan Sum")]: "5",
            [slot("18:00-19:00", "Plan Sum")]: "3",
          },
        }),
      ],
      NOW,
    );
    const plan1 = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    const plan2 = layout.trends.shift2.series.find((series) => series.role === "plan")!;
    assert.equal(plan1.values[6], 5);
    assert.ok(plan1.values.slice(7).every((value) => value === null));
    assert.equal(plan2.values[0], 3);
    assert.ok(plan2.values.slice(1).every((value) => value === null));
  });

  it("plots Plan Sum values on both shifts without filling blank cells", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Plan Sum")]: "2",
            [slot("7:00-8:00", "Plan Sum")]: "4",
            [slot("8:15-9:00", "Plan Sum")]: "6",
            [slot("18:00-19:00", "Plan Sum")]: "2",
            [slot("19:00-20:00", "Plan Sum")]: "4",
            [slot("20:15-21:00", "Plan Sum")]: "6",
          },
        }),
      ],
      NOW,
    );
    const plan1 = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    const plan2 = layout.trends.shift2.series.find((series) => series.role === "plan")!;
    assert.deepEqual(plan1.values.slice(0, 3), [2, 4, 6]);
    assert.ok(plan1.values.slice(3).every((value) => value === null));
    assert.deepEqual(plan2.values.slice(0, 3), [2, 4, 6]);
    assert.ok(plan2.values.slice(3).every((value) => value === null));
  });

  it("does not plot hourly Plan Quantity when Plan Sum is absent", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Plan Quantity")]: "2",
            [slot("7:00-8:00", "Plan Quantity")]: "2",
            [slot("8:15-9:00", "Plan Quantity")]: "2",
          },
        }),
      ],
      NOW,
    );
    const plan = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    assert.ok(plan.values.every((value) => value === null));
  });

  it("leaves blank Plan Sum cells null and emits no zero PLAN line when none is entered", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          values: {
            [slot("6:15-7:00", "Plan Sum")]: "4",
            [slot("7:00-8:00", "Plan Sum")]: "  ",
            [slot("8:15-9:00", "Plan Sum")]: "5",
          },
        }),
      ],
      NOW,
    );
    const plan = layout.trends.shift1.series.find((series) => series.role === "plan")!;
    assert.deepEqual(plan.values.slice(0, 3), [4, null, 5]);
    assert.ok(plan.values.slice(3).every((value) => value === null));
    const plan2 = layout.trends.shift2.series.find((series) => series.role === "plan")!;
    assert.ok(plan2.values.every((value) => value === null));

    const blank = buildAssemblyBoardLayout(
      [board({ values: { [slot("6:15-7:00", "Plan Sum")]: "   " } })],
      NOW,
    );
    const blankPlan = blank.trends.shift1.series.find((series) => series.role === "plan")!;
    assert.ok(blankPlan.values.every((value) => value === null));
  });

  it("keeps one PLAN/OUTPUT/GOOD/SCRAP set for two counters on one board", () => {
    const rows = [
      board({
        lineKey: "1",
        values: {
          [slot("12:00-13:00", "Plan Sum")]: "5",
          [slot("6:15-7:00", "Actual Quantity")]: "2",
          [slot("6:15-7:00", "Actual Sum")]: "2",
        },
      }),
    ];
    const layout = buildAssemblyBoardLayout(rows, NOW, { deviceLineKeys: ["1", "1"] });
    assert.equal(layout.lines.length, 3);
    assert.equal(layout.trends.shift1.series.length, 12);
    assert.deepEqual(
      layout.trends.shift1.series.filter((series) => series.lineKey === "line:1").map((series) => series.role),
      ["plan", "output", "good", "scrap"],
    );
    assert.deepEqual(
      layout.trends.shift1.series.map((series) => series.label),
      [
        "Assembly Line 1 PLAN",
        "Assembly Line 1 OUTPUT",
        "Assembly Line 1 GOOD",
        "Assembly Line 1 SCRAP",
        "Assembly Line 2 PLAN",
        "Assembly Line 2 OUTPUT",
        "Assembly Line 2 GOOD",
        "Assembly Line 2 SCRAP",
        "Assembly Line 3 PLAN",
        "Assembly Line 3 OUTPUT",
        "Assembly Line 3 GOOD",
        "Assembly Line 3 SCRAP",
      ],
    );

    const doubled = buildAssemblyBoardLayout(
      [
        board({
          createdAt: "2026-09-23T22:10:00Z",
          lifecycle: "ARCHIVED",
          lineKey: "1",
          values: { [slot("12:00-13:00", "Plan Sum")]: "9" },
        }),
        board({
          createdAt: "2026-09-23T22:40:00Z",
          lineKey: "1",
          values: {
            [slot("12:00-13:00", "Plan Sum")]: "5",
            [slot("6:15-7:00", "Actual Quantity")]: "2",
            [slot("6:15-7:00", "Actual Sum")]: "2",
          },
        }),
      ],
      NOW,
    );
    const plan = doubled.trends.shift1.series.find(
      (series) => series.role === "plan" && series.lineKey === "line:1",
    );
    assert.equal(
      doubled.trends.shift1.series.filter((series) => series.role === "plan" && series.lineKey === "line:1")
        .length,
      1,
    );
    assert.equal(plan?.values[6], 5);
    assert.ok(plan?.values.slice(7).every((value) => value === null));
  });

  it("leaves Assembly Line 1 empty when distinct raw keys both canonicalize to 1", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          createdAt: "2026-09-23T22:10:00Z",
          lineKey: "LINE 1",
          values: {
            [slot("6:15-7:00", "Actual Quantity")]: "3",
            [slot("6:15-7:00", "Actual Sum")]: "3",
          },
        }),
        board({
          createdAt: "2026-09-23T22:40:00Z",
          lineKey: "Assembly Line 1",
          values: {
            [slot("6:15-7:00", "Actual Quantity")]: "8",
            [slot("6:15-7:00", "Actual Sum")]: "8",
            [slot("6:15-7:00", "Plan Sum")]: "12",
          },
        }),
        board({
          lineKey: "LINE-AH4",
          values: { [slot("6:15-7:00", "Actual Quantity")]: "1" },
        }),
      ],
      NOW,
    );
    assert.deepEqual(
      layout.lines.map((line) => [line.lineLabel, line.shift1.actualQty]),
      [
        ["Assembly Line 1", 0],
        ["Assembly Line 2", 0],
        ["Assembly Line 3", 0],
      ],
    );
    assert.equal(
      layout.trends.shift1.series.filter((series) => series.role === "output").length,
      3,
    );
  });

  it("shows a single naming-variant board on its standard slot", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          lineKey: "Assembly Line 1",
          values: {
            [slot("6:15-7:00", "Actual Quantity")]: "8",
            [slot("6:15-7:00", "Actual Sum")]: "8",
            [slot("6:15-7:00", "Plan Sum")]: "12",
          },
        }),
      ],
      NOW,
    );
    assert.equal(layout.lines[0]!.shift1.actualQty, 8);
    const output = layout.trends.shift1.series.find(
      (series) => series.role === "output" && series.lineKey === "line:1",
    )!;
    const plan = layout.trends.shift1.series.find(
      (series) => series.role === "plan" && series.lineKey === "line:1",
    )!;
    assert.equal(output.values[0], 8);
    assert.equal(plan.values[0], 12);
  });

  it("names numeric lines on the tile and the trend without duplicating two counters", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({
          lineKey: " 2 ",
          values: {
            [slot("6:15-7:00", "Actual Quantity")]: "4",
            [slot("6:15-7:00", "Plan Quantity")]: "5",
            [slot("6:15-7:00", "Plan Sum")]: "5",
          },
        }),
        board({ lineKey: "3", values: { [slot("7:00-8:00", "Actual Quantity")]: "1" } }),
      ],
      NOW,
      { deviceLineKeys: ["2", "2"] },
    );
    assert.deepEqual(
      layout.lines.map((line) => [line.lineLabel, line.shift1.actualQty]),
      [
        ["Assembly Line 1", 0],
        ["Assembly Line 2", 4],
        ["Assembly Line 3", 1],
      ],
    );
    assert.deepEqual(
      layout.trends.shift1.series.map((series) => series.label),
      [
        "Assembly Line 1 PLAN",
        "Assembly Line 1 OUTPUT",
        "Assembly Line 1 GOOD",
        "Assembly Line 1 SCRAP",
        "Assembly Line 2 PLAN",
        "Assembly Line 2 OUTPUT",
        "Assembly Line 2 GOOD",
        "Assembly Line 2 SCRAP",
        "Assembly Line 3 PLAN",
        "Assembly Line 3 OUTPUT",
        "Assembly Line 3 GOOD",
        "Assembly Line 3 SCRAP",
      ],
    );
  });

  it("keeps null-line and non-standard boards out of the three fixed slots when key 1 is present", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({ lineKey: null, values: { [slot("6:15-7:00", "Actual Quantity")]: "3" } }),
        board({ lineKey: "1", values: { [slot("6:15-7:00", "Actual Quantity")]: "8" } }),
        board({ lineKey: "LINE-AH4" }),
      ],
      NOW,
    );
    assert.deepEqual(
      layout.lines.map((line) => line.lineLabel),
      ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"],
    );
    assert.deepEqual(
      layout.trends.shift1.series
        .filter((series) => series.role === "output")
        .map((series) => series.label),
      ["Assembly Line 1 OUTPUT", "Assembly Line 2 OUTPUT", "Assembly Line 3 OUTPUT"],
    );
    assert.equal(layout.lines[0]!.shift1.actualQty, 8);
    assert.equal(layout.summary.actualQty, 8);
  });
});

describe("selectCanonicalBoards", () => {
  it("prefers keyed rows over legacy rows for the same owner and line", () => {
    const keyed = board({ createdAt: "2026-09-23T22:00:00Z" });
    const legacy = board({
      dayKey: null,
      createdAt: "2026-09-24T01:00:00Z",
      values: { Date: DAY },
    });
    assert.deepEqual(
      selectCanonicalBoards([keyed, legacy], DAY).map((r) => r.id),
      [keyed.id],
    );
  });

  it("falls back to a legacy row matched by Date", () => {
    const legacy = board({ dayKey: null, values: { Date: DAY } });
    assert.deepEqual(
      selectCanonicalBoards([legacy], DAY).map((r) => r.id),
      [legacy.id],
    );
  });
});

describe("productionWeekDayKeys", () => {
  it("returns Monday–Saturday around the production day", () => {
    assert.deepEqual(productionWeekDayKeys(DAY), [
      "2026-09-21",
      "2026-09-22",
      "2026-09-23",
      "2026-09-24",
      "2026-09-25",
      "2026-09-26",
    ]);
  });

  it("maps a Sunday production day to the preceding week", () => {
    assert.deepEqual(productionWeekDayKeys("2026-09-27").slice(0, 1), ["2026-09-21"]);
  });
});

describe("assemblyBoardDayKeys", () => {
  it("adds the week's Sunday so today's boards are always loaded", () => {
    assert.deepEqual(assemblyBoardDayKeys(DAY), [
      "2026-09-21",
      "2026-09-22",
      "2026-09-23",
      "2026-09-24",
      "2026-09-25",
      "2026-09-26",
      "2026-09-27",
    ]);
    assert.ok(assemblyBoardDayKeys("2026-09-27").includes("2026-09-27"));
    assert.equal(productionWeekSundayKey("2026-09-27"), "2026-09-27");
    assert.equal(productionWeekSundayKey("2026-09-21"), "2026-09-27");
  });
});

describe("buildAssemblyBoardLayout: Sunday", () => {
  // Sunday 27 Sep 2026, 10:00 Asia/Manila.
  const SUNDAY_NOW = new Date("2026-09-27T02:00:00Z");
  const SUNDAY = "2026-09-27";

  it("includes Sunday's boards in today's tiles and summary and shows Sunday as a separate bar", () => {
    const layout = buildAssemblyBoardLayout(
      [
        board({ dayKey: SUNDAY, lineKey: "1", values: { [slot("6:15-7:00", "Actual Quantity")]: "9" } }),
        board({ dayKey: "2026-09-26", lineKey: "1", values: { [slot("6:15-7:00", "Actual Quantity")]: "4" } }),
      ],
      SUNDAY_NOW,
    );
    assert.equal(layout.productionDayKey, SUNDAY);
    assert.equal(layout.lines.length, 3);
    assert.equal(layout.summary.actualQty, 9);
    assert.deepEqual(
      layout.week.map((bar) => bar.weekday),
      ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"],
    );
    assert.equal(layout.week.at(-1)!.actualQty, 4);
    assert.ok(layout.week.every((bar) => !bar.isToday));
    assert.deepEqual(layout.sunday, { dayKey: SUNDAY, weekday: "SUNDAY", actualQty: 9, isToday: true });
  });

  it("has no Sunday bar when Sunday has no board", () => {
    assert.equal(buildAssemblyBoardLayout([board({ values: {} })], NOW).sunday, null);
    assert.equal(buildAssemblyBoardLayout([], SUNDAY_NOW).sunday, null);
  });

  it("never shows a future Sunday, even if a board exists for it", () => {
    const layout = buildAssemblyBoardLayout(
      [board({ dayKey: SUNDAY, values: { [slot("6:15-7:00", "Actual Quantity")]: "2" } })],
      NOW,
    );
    assert.equal(layout.sunday, null);
  });
});

describe("production counter label", () => {
  it("labels the counter value as the line total, not the owner's", () => {
    assert.equal(COUNTER_ACTUAL_LABEL, "Line actual");
    const dashboardDir = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../components/dashboard",
    );
    for (const file of ["ProductionCountersPanel.tsx", "AssemblyBoard.tsx"]) {
      const source = readFileSync(path.join(dashboardDir, file), "utf8");
      assert.ok(source.includes("{COUNTER_ACTUAL_LABEL}"), file);
      assert.ok(!source.includes("Owner actual"), file);
    }
  });
});

function tile(lineLabel: string) {
  return buildAssemblyBoardLayout([], NOW, { deviceLineKeys: [lineLabel] }).lines[0]!;
}

function lineTiles(count: number) {
  const keys = Array.from({ length: count }, (_, i) => `L${i + 1}`);
  return buildAssemblyBoardLayout([], NOW, { deviceLineKeys: keys }).lines;
}

function slotKinds(count: number) {
  return buildLineSlots(lineTiles(count)).map((s) => (s.kind === "line" ? s.line.lineLabel : s.kind));
}

const SHIFT_COUNT = 2;

describe("line grid: 3 columns per shift", () => {
  it("uses three columns", () => {
    assert.equal(LINE_COLUMNS, 3);
  });

  it("shows exactly 6 Unassigned boxes in total when there are no lines", () => {
    const slots = buildLineSlots([]);
    assert.equal(slots.length * SHIFT_COUNT, 6);
    assert.ok(slots.every((s) => s.kind === "unassigned"));
    assert.equal(new Set(slots.map((s) => (s.kind === "unassigned" ? s.key : ""))).size, 3);
    assert.equal(lineGridRows(0), 1);
  });

  it("pads 1 or 2 lines with Unassigned up to 3 boxes per shift", () => {
    assert.deepEqual(slotKinds(1), ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"]);
    assert.deepEqual(slotKinds(2), ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"]);
    assert.equal(buildLineSlots([tile("1")]).length * SHIFT_COUNT, 6);
  });

  it("shows exactly 3 real boxes per shift at 3 lines, with no placeholder", () => {
    assert.deepEqual(slotKinds(3), ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"]);
    assert.equal(lineGridRows(3), 1);
    assert.equal(lineGridBlankCells(3), 0);
  });

  it("always exposes exactly three fixed assembly-line slots from the layout", () => {
    const kinds = slotKinds(10);
    assert.deepEqual(kinds, ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"]);
    assert.equal(lineGridRows(3), 1);
    assert.equal(lineGridBlankCells(3), 0);
  });

  it("keeps fixed Assembly Line 1–3 order regardless of other stored keys", () => {
    const layout = buildAssemblyBoardLayout(
      [board({ lineKey: null }), board({ lineKey: "10" }), board({ lineKey: "2" })],
      NOW,
      { deviceLineKeys: ["1", "11"] },
    );
    assert.deepEqual(
      buildLineSlots(layout.lines).map((s) => (s.kind === "line" ? s.line.lineLabel : s.kind)),
      ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"],
    );
  });

  it("keeps summary and week board-only with 10 device-only lines", () => {
    const rows = [
      board({
        lineKey: "1",
        values: {
          [slot("6:15-7:00", "Plan Quantity")]: "10",
          [slot("6:15-7:00", "Actual Quantity")]: "5",
        },
      }),
    ];
    const deviceLineKeys = Array.from({ length: 10 }, (_, i) => `D${i + 1}`);
    const without = buildAssemblyBoardLayout(rows, NOW);
    const withDevices = buildAssemblyBoardLayout(rows, NOW, { deviceLineKeys });
    assert.equal(withDevices.lines.length, 3);
    assert.equal(lineGridRows(withDevices.lines.length), 1);
    assert.deepEqual(withDevices.summary, without.summary);
    assert.deepEqual(withDevices.week, without.week);
    const boardOutput = without.trends.shift1.series.find(
      (series) => series.role === "output" && series.lineKey === "line:1",
    )!;
    const deviceBoardOutput = withDevices.trends.shift1.series.find(
      (series) => series.role === "output" && series.lineKey === "line:1",
    )!;
    assert.deepEqual(deviceBoardOutput.values, boardOutput.values);
    assert.equal(withDevices.trends.shift1.series.length, 12);
    assert.ok(
      withDevices.trends.shift1.series
        .filter((series) => series.lineKey !== "line:1")
        .every((series) => series.values.every((value) => value === 0 || value === null)),
    );
  });
});

describe("line capacity warning", () => {
  it("measures the height added by rows beyond the first", () => {
    assert.equal(lineGridExtraRowsPx(300, 1, 6), 0);
    // 3 rows of 96px + 2 gaps = 300; extra = 2 rows + 2 gaps.
    assert.equal(lineGridExtraRowsPx(300, 3, 6), 204);
    assert.equal(lineGridExtraRowsPx(0, 3, 6), 0);
  });

  it("ignores page scrolling with a single row (short screen, unrelated overflow)", () => {
    assert.equal(shouldWarnLineCapacity({ rows: 1, overflowPx: 120, extraRowsPx: 0 }), false);
  });

  it("does not warn when the extra rows fit", () => {
    assert.equal(shouldWarnLineCapacity({ rows: 3, overflowPx: 0, extraRowsPx: 408 }), false);
    assert.equal(shouldWarnLineCapacity({ rows: 3, overflowPx: 1, extraRowsPx: 408 }), false);
  });

  it("warns when the extra full-size rows push the layout past the trend minimum", () => {
    assert.equal(shouldWarnLineCapacity({ rows: 3, overflowPx: 40, extraRowsPx: 408 }), true);
    assert.equal(shouldWarnLineCapacity({ rows: 2, overflowPx: 300, extraRowsPx: 204 }), true);
  });

  it("keeps rows full-size and lets the dashboard scroll instead of the grid", () => {
    const dashboardDir = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../components/dashboard",
    );
    const grid = readFileSync(path.join(dashboardDir, "ShiftLineGrid.tsx"), "utf8");
    for (const required of ["grid-cols-3", "lineGridRows", "minmax(min-content, 1fr)", 'role="status"', "title={warning}"]) {
      assert.ok(grid.includes(required), `ShiftLineGrid has ${required}`);
    }
    for (const forbidden of ["compact", "minColumn", "@max-[170px]", "absolute top-1 right-1", "overflow-y-auto", "overflow-auto"]) {
      assert.ok(!grid.includes(forbidden), `ShiftLineGrid has no ${forbidden}`);
    }

    const board = readFileSync(path.join(dashboardDir, "AssemblyBoard.tsx"), "utf8");
    for (const required of ["min-h-[160px]", "portrait:min-h-[240px]", "2xl:min-h-[220px]", "minmax(min-content,1fr)"]) {
      assert.ok(board.includes(required), `AssemblyBoard has ${required}`);
    }
    assert.ok(!board.includes("flex min-h-0 flex-1 flex-col overflow-hidden"), "trend section has no min-h-0");

    const view = readFileSync(path.join(dashboardDir, "AssemblyDashboardView.tsx"), "utf8");
    assert.ok(view.includes("data-dashboard-scroll"));
    assert.ok(view.includes("overflow-y-auto"));
  });
});

describe("hydration-safe board formatting", () => {
  it("has no relative time before the client clock exists", () => {
    const stamp = new Date("2026-09-24T11:20:19Z");
    assert.equal(relativeTimeText(stamp, null), null);
    assert.equal(relativeTimeText(stamp, NOW), "7 seconds ago");
  });

  it("formats counts and clocks independently of the runtime locale and time zone", () => {
    assert.equal(formatCount(12345), "12,345");
    assert.equal(formatManilaClock(NOW), "7:20:26 PM");
  });

  it("keeps time-dependent text out of the board's server render", () => {
    const dashboardDir = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../components/dashboard",
    );
    for (const file of ["AssemblyBoard.tsx", "ShiftLineGrid.tsx", "DailySummaryPanel.tsx"]) {
      const source = readFileSync(path.join(dashboardDir, file), "utf8");
      assert.ok(!source.includes("suppressHydrationWarning"), file);
      assert.ok(!source.includes("toLocaleTimeString(undefined"), file);
      assert.ok(!source.includes(".toLocaleString()"), file);
    }
    const board = readFileSync(path.join(dashboardDir, "AssemblyBoard.tsx"), "utf8");
    assert.ok(!board.includes("formatRelativeTime("), "relative time must go through relativeTimeText");
  });
});
