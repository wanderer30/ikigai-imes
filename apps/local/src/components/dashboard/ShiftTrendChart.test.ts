import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AssemblyTrendSeries } from "@/lib/dashboard/assembly-board-layout";
import {
  assemblyLineColor,
  buildTrendLabelValues,
  isLineFullyVisible,
  metricStrokeDash,
  pointLabelMetric,
  toggleLineVisibility,
} from "./ShiftTrendChart";

const KEYS = ["line:1:plan", "line:1", "line:1:good", "line:1:scrap"];

function series(partial: Partial<AssemblyTrendSeries> & Pick<AssemblyTrendSeries, "key" | "role" | "values">): AssemblyTrendSeries {
  return {
    label: partial.label ?? partial.key,
    lineKey: partial.lineKey ?? "line:1",
    lineLabel: partial.lineLabel ?? "Line 1",
    ...partial,
  };
}

describe("toggleLineVisibility", () => {
  it("hides all series when every metric is currently visible", () => {
    const next = toggleLineVisibility(KEYS, new Set());
    assert.deepEqual([...next].sort(), [...KEYS].sort());
    assert.equal(isLineFullyVisible(KEYS, next), false);
  });

  it("shows all series when none are visible", () => {
    const next = toggleLineVisibility(KEYS, new Set(KEYS));
    assert.equal(next.size, 0);
    assert.equal(isLineFullyVisible(KEYS, next), true);
  });

  it("shows all series when only some metrics are enabled", () => {
    const partial = new Set(["line:1:plan", "line:1:scrap"]);
    const next = toggleLineVisibility(KEYS, partial);
    assert.equal(next.size, 0);
    assert.equal(isLineFullyVisible(KEYS, next), true);
  });

  it("does not change visibility of other lines' series", () => {
    const other = "line:2";
    const next = toggleLineVisibility(KEYS, new Set([other]));
    assert.ok(next.has(other));
    assert.ok(KEYS.every((key) => next.has(key)));
  });
});

describe("isLineFullyVisible", () => {
  it("is false for an empty key list", () => {
    assert.equal(isLineFullyVisible([], new Set()), false);
  });

  it("is false when any metric is hidden", () => {
    assert.equal(isLineFullyVisible(KEYS, new Set(["line:1:good"])), false);
  });
});

describe("pointLabelMetric", () => {
  it("prefers OUTPUT when both OUTPUT and GOOD are visible with values", () => {
    assert.equal(
      pointLabelMetric({
        outputVisible: true,
        goodVisible: true,
        outputValue: 40,
        goodValue: 38,
      }),
      "output",
    );
  });

  it("uses GOOD when only GOOD is visible", () => {
    assert.equal(
      pointLabelMetric({
        outputVisible: false,
        goodVisible: true,
        outputValue: 40,
        goodValue: 38,
      }),
      "good",
    );
  });

  it("uses OUTPUT when only OUTPUT is visible", () => {
    assert.equal(
      pointLabelMetric({
        outputVisible: true,
        goodVisible: false,
        outputValue: 40,
        goodValue: 38,
      }),
      "output",
    );
  });

  it("returns null when both OUTPUT and GOOD are hidden", () => {
    assert.equal(
      pointLabelMetric({
        outputVisible: false,
        goodVisible: false,
        outputValue: 40,
        goodValue: 38,
      }),
      null,
    );
  });

  it("falls back to GOOD when OUTPUT is visible but null and GOOD has a value", () => {
    assert.equal(
      pointLabelMetric({
        outputVisible: true,
        goodVisible: true,
        outputValue: null,
        goodValue: 12,
      }),
      "good",
    );
  });

  it("labels a valid zero and skips null", () => {
    assert.equal(
      pointLabelMetric({
        outputVisible: true,
        goodVisible: true,
        outputValue: 0,
        goodValue: 5,
      }),
      "output",
    );
    assert.equal(
      pointLabelMetric({
        outputVisible: true,
        goodVisible: false,
        outputValue: null,
        goodValue: 5,
      }),
      null,
    );
  });
});

describe("buildTrendLabelValues", () => {
  const line1 = [
    series({
      key: "line:1:plan",
      role: "plan",
      values: [45, 90, 135],
    }),
    series({
      key: "line:1",
      role: "output",
      values: [10, 20, null],
    }),
    series({
      key: "line:1:good",
      role: "good",
      values: [8, 18, 25],
    }),
    series({
      key: "line:1:scrap",
      role: "scrap",
      values: [2, 2, 2],
    }),
  ];

  it("labels multiple hourly OUTPUT points, not only the last", () => {
    const labels = buildTrendLabelValues(line1, new Set());
    assert.deepEqual(labels[1], [10, 20, null]);
    assert.deepEqual(labels[2], [null, null, 25], "GOOD fills the null OUTPUT hour");
    assert.deepEqual(labels[0], [null, null, null], "PLAN never labels");
    assert.deepEqual(labels[3], [null, null, null], "SCRAP never labels");
  });

  it("suppresses GOOD labels when OUTPUT is visible with values", () => {
    const labels = buildTrendLabelValues(line1, new Set());
    assert.equal(labels[1]![0], 10);
    assert.equal(labels[2]![0], null);
    assert.equal(labels[2]![1], null);
  });

  it("shows GOOD labels at every point when only GOOD is visible", () => {
    const hidden = new Set(["line:1", "line:1:plan", "line:1:scrap"]);
    const labels = buildTrendLabelValues(line1, hidden);
    assert.deepEqual(labels[1], [null, null, null]);
    assert.deepEqual(labels[2], [8, 18, 25]);
  });

  it("shows no OUTPUT/GOOD labels when both are hidden", () => {
    const hidden = new Set(["line:1", "line:1:good"]);
    const labels = buildTrendLabelValues(line1, hidden);
    assert.deepEqual(labels[1], [null, null, null]);
    assert.deepEqual(labels[2], [null, null, null]);
  });

  it("keeps zero labeled and leaves null unlabeled", () => {
    const rows = [
      series({ key: "a", role: "output", values: [0, null, 5] }),
      series({ key: "a:good", role: "good", values: [0, 3, 4] }),
    ];
    const labels = buildTrendLabelValues(rows, new Set());
    assert.deepEqual(labels[0], [0, null, 5]);
    assert.deepEqual(labels[1], [null, 3, null]);
  });

  it("labels each assembly line independently", () => {
    const rows = [
      series({
        key: "line:1",
        lineKey: "line:1",
        role: "output",
        values: [10, 20],
      }),
      series({
        key: "line:1:good",
        lineKey: "line:1",
        role: "good",
        values: [9, 19],
      }),
      series({
        key: "line:2",
        lineKey: "line:2",
        role: "output",
        values: [null, 30],
      }),
      series({
        key: "line:2:good",
        lineKey: "line:2",
        role: "good",
        values: [7, 28],
      }),
    ];
    const labels = buildTrendLabelValues(rows, new Set());
    assert.deepEqual(labels[0], [10, 20]);
    assert.deepEqual(labels[1], [null, null]);
    assert.deepEqual(labels[2], [null, 30]);
    assert.deepEqual(labels[3], [7, null]);
  });

  it("does not let PLAN/SCRAP visibility create OUTPUT/GOOD labels", () => {
    const labels = buildTrendLabelValues(
      line1,
      new Set(["line:1", "line:1:good"]),
    );
    assert.ok(labels.every((row) => row.every((value) => value === null)));
  });
});

describe("metricStrokeDash", () => {
  it("dashes only PLAN; OUTPUT, GOOD, and SCRAP stay solid for every line", () => {
    assert.equal(metricStrokeDash("plan"), "6 4");
    assert.equal(metricStrokeDash("output"), undefined);
    assert.equal(metricStrokeDash("good"), undefined);
    assert.equal(metricStrokeDash("scrap"), undefined);
  });
});

describe("assemblyLineColor", () => {
  it("gives each assembly line a distinct color shared by all its metrics", () => {
    const line1 = assemblyLineColor(0);
    const line2 = assemblyLineColor(1);
    const line3 = assemblyLineColor(2);
    assert.notEqual(line1, line2);
    assert.notEqual(line2, line3);
    assert.notEqual(line1, line3);
    // Same line index → same color (PLAN/OUTPUT/GOOD/SCRAP all use this).
    assert.equal(assemblyLineColor(0), line1);
    assert.equal(assemblyLineColor(3), line1);
  });
});
