import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AUDIT_ACTION_LABELS } from "@/lib/constants/audit-actions";
import {
  SAMPLE_MAX_LINES,
  SAMPLE_NOW,
  buildSampleDashboardStats,
  parseSampleLineCount,
  slotMinutes,
} from "./assembly-board-fixtures";

function increments(values: Array<number | null>): number[] {
  const visible = values.filter((v): v is number => v !== null);
  return visible.map((v, i) => v - (i === 0 ? 0 : visible[i - 1]!));
}

describe("assembly board SAMPLE fixtures", () => {
  it("reproduces the reference picture with three lines", () => {
    const board = buildSampleDashboardStats(3).assemblyBoard!;
    assert.equal(board.productionDayKey, "2026-09-24");
    assert.deepEqual(
      [board.summary.planQty, board.summary.actualQty, board.summary.scrapQty, board.summary.percent],
      [3000, 1377, 2, 46],
    );
    assert.deepEqual(
      board.lines.map((l) => [l.lineLabel, l.shift1.actualQty, l.shift1.percent, l.shift2.actualQty]),
      [
        ["Assembly Line 1", 425, 85, 50],
        ["Assembly Line 2", 450, 90, 47],
        ["Assembly Line 3", 350, 70, 55],
      ],
    );
    assert.equal(board.trends.shift1.title, "K2V_1st Shift");
    assert.deepEqual(
      board.week.map((d) => d.actualQty),
      [2880, 2955, 2970, 1377, null, null],
    );
  });

  it("shapes hourly trends by slot length and pace while keeping the shift totals", () => {
    const board = buildSampleDashboardStats(3).assemblyBoard!;
    const { shift1, shift2 } = board.trends;

    const shift1Output = shift1.series.filter((series) => series.role === "output");
    const shift1Plan = shift1.series.filter((series) => series.role === "plan");
    const shift1Good = shift1.series.filter((series) => series.role === "good");
    const shift1Scrap = shift1.series.filter((series) => series.role === "scrap");
    assert.equal(shift1Output.length, 3);
    assert.equal(shift1Plan.length, 3);
    assert.equal(shift1Good.length, 3);
    assert.equal(shift1Scrap.length, 3);
    shift1Output.forEach((series, i) => {
      assert.equal(series.values.at(-1), board.lines[i]!.shift1.actualQty);
      assert.ok(new Set(increments(series.values)).size > 2, `${series.label} is not a straight ramp`);
      const scrap = shift1Scrap[i]!.values.at(-1)!;
      assert.equal(shift1Good[i]!.values.at(-1), series.values.at(-1)! - scrap);
      assert.equal(scrap, board.lines[i]!.shift1.scrapQty);
    });
    shift1Plan.forEach((series, i) => {
      assert.equal(series.values.at(-1), board.lines[i]!.shift1.planQty);
      assert.ok(series.values.every((value) => value !== null));
      const visible = series.values.filter((v): v is number => v !== null);
      assert.ok(
        visible.every((value, index) => index === 0 || value >= visible[index - 1]!),
        `${series.label} Plan Sum is not non-decreasing`,
      );
    });
    const line3 = increments(shift1Output[2]!.values);
    assert.ok(line3[7]! < line3[6]! / 3, "Assembly Line 3 shows the 13:15 stoppage");

    const shift2Output = shift2.series.filter((series) => series.role === "output");
    assert.deepEqual(
      shift2Output.map((s) => s.values.filter((v) => v !== null)),
      [
        [35, 50],
        [33, 47],
        [39, 55],
      ],
    );
    assert.ok(shift2Output.every((s) => s.values.slice(2).every((v) => v === null)));
    const shift2Plan = shift2.series.filter((series) => series.role === "plan");
    shift2Plan.forEach((series, i) => {
      assert.equal(series.values.at(-1), board.lines[i]!.shift2.planQty);
      assert.ok(series.values.every((value) => value !== null));
    });
  });

  it("keeps counters consistent with their latest count events", () => {
    const stats = buildSampleDashboardStats(3);
    const times = stats.counterActivity.map((e) => e.timestamp.getTime());
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
    assert.ok(stats.counterActivity.every((e) => e.slotLabel === "19:00-20:00"));
    const slotStart = new Date("2026-09-24T19:00:00+08:00").getTime();
    assert.ok(times.every((t) => t >= slotStart && t <= SAMPLE_NOW.getTime()));

    for (const counter of stats.productionCounters) {
      const latest = stats.counterActivity.find((e) => e.deviceCode === counter.deviceCode);
      assert.ok(latest, `${counter.deviceCode} has recent activity`);
      assert.equal(counter.lastSeenAt?.getTime(), latest.timestamp.getTime());
      assert.equal(counter.statusKind, "receiving");
    }
    assert.deepEqual(
      stats.productionCounters.map((c) => c.actualQty),
      [475, 497, 405],
    );
  });

  it("lists varied form updates in live audit-message form across the production day", () => {
    const stats = buildSampleDashboardStats(3);
    const times = stats.formActivity.map((a) => a.timestamp.getTime());
    assert.equal(stats.formActivity.length, 9);
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
    const dayStart = new Date("2026-09-24T06:00:00+08:00").getTime();
    assert.ok(times.every((t) => t >= dayStart && t <= SAMPLE_NOW.getTime()));
    const labels = new Set(Object.values(AUDIT_ACTION_LABELS));
    assert.ok(stats.formActivity.every((a) => labels.has(a.message.split(" — ")[0]!)));
    assert.ok(new Set(stats.formActivity.map((a) => a.userName)).size >= 4);

    const oneLine = buildSampleDashboardStats(1).formActivity;
    assert.ok(oneLine.every((a) => !/Line Leader 2|Line Leader 3/.test(a.userName)));
  });

  it("measures slot lengths, including the slot that ends at midnight", () => {
    assert.equal(slotMinutes("6:15-7:00"), 45);
    assert.equal(slotMinutes("15:10-16:00"), 50);
    assert.equal(slotMinutes("23:30-00:00"), 30);
  });

  it("keeps three empty assembly-line slots when no sample boards are requested", () => {
    const stats = buildSampleDashboardStats(0);
    assert.deepEqual(
      stats.assemblyBoard!.lines.map((l) => [l.lineLabel, l.shift1.actualQty, l.shift2.actualQty]),
      [
        ["Assembly Line 1", 0, 0],
        ["Assembly Line 2", 0, 0],
        ["Assembly Line 3", 0, 0],
      ],
    );
    assert.equal(stats.productionCounters.length, 0);
    assert.equal(stats.counterActivity.length, 0);
  });

  it("always exposes the three fixed assembly-line slots; counters follow the sample count", () => {
    for (const count of [1, 2, 3]) {
      const stats = buildSampleDashboardStats(count);
      const labels = stats.assemblyBoard!.lines.map((l) => l.lineLabel);
      assert.deepEqual(labels, ["Assembly Line 1", "Assembly Line 2", "Assembly Line 3"]);
      assert.equal(stats.productionCounters.length, count);
      const filled = stats.assemblyBoard!.lines.filter(
        (l) => l.shift1.actualQty > 0 || l.shift2.actualQty > 0,
      );
      assert.equal(filled.length, count);
    }
    const max = buildSampleDashboardStats(SAMPLE_MAX_LINES);
    assert.equal(max.assemblyBoard!.lines.at(-1)!.lineLabel, "Assembly Line 3");
    assert.equal(max.productionCounters.length, SAMPLE_MAX_LINES);
  });

  it("clamps the requested line count", () => {
    assert.equal(parseSampleLineCount(undefined), 3);
    assert.equal(parseSampleLineCount("6"), 3);
    assert.equal(parseSampleLineCount("99"), 3);
    assert.equal(parseSampleLineCount("3"), 3);
    assert.equal(parseSampleLineCount("-1"), 0);
    assert.equal(parseSampleLineCount("abc"), 3);
  });
});
