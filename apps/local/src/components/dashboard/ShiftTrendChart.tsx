"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AssemblyShiftTrend,
  AssemblyTrendMetric,
  AssemblyTrendSeries,
} from "@/lib/dashboard/assembly-board-layout";
import { formatCount } from "@/components/dashboard/board-format";
import { cn } from "@/lib/utils";

type ShiftTrendChartProps = {
  trend: AssemblyShiftTrend;
  /** Wider layout uses slightly larger axis ticks; labels follow the same selection rules either way. */
  wide: boolean;
};

/**
 * One color per assembly line (index 0/1/2). All metrics on that line share it;
 * PLAN is distinguished by dash, not by a different hue.
 */
const ASSEMBLY_LINE_COLORS = ["#5B9BD5", "#ED7D31", "#70AD47"] as const;

/** PLAN is always dashed; OUTPUT / GOOD / SCRAP are always solid. */
const PLAN_STROKE_DASH = "6 4";

const METRIC_ORDER: AssemblyTrendMetric[] = ["plan", "output", "good", "scrap"];

type TrendPoint = Record<string, number | string | null> & { tick: string; slot: string };

type LineControlGroup = {
  lineKey: string;
  lineLabel: string;
  lineIndex: number;
  series: AssemblyTrendSeries[];
};

function slotStart(slotLabel: string): string {
  return slotLabel.split("-")[0]?.trim() || slotLabel;
}

function formatLabel(value: unknown): string {
  return typeof value === "number" ? formatCount(value) : "";
}

function isPlottableQuantity(value: number | null | undefined): value is number {
  return typeof value === "number";
}

/**
 * Which metric supplies the numeric point label for one line at one hour.
 * Prefer OUTPUT when both are visible; fall back to GOOD when OUTPUT is null
 * at that point (or OUTPUT is hidden) and GOOD has a real value.
 */
export function pointLabelMetric(input: {
  outputVisible: boolean;
  goodVisible: boolean;
  outputValue: number | null | undefined;
  goodValue: number | null | undefined;
}): "output" | "good" | null {
  const outputOk = input.outputVisible && isPlottableQuantity(input.outputValue);
  const goodOk = input.goodVisible && isPlottableQuantity(input.goodValue);
  if (outputOk) return "output";
  if (goodOk) return "good";
  return null;
}

/**
 * Per-series label values aligned to slot indexes. Non-labeled cells are null
 * so LabelList skips them; zero remains a number and is shown.
 */
export function buildTrendLabelValues(
  series: AssemblyTrendSeries[],
  hiddenKeys: ReadonlySet<string>,
): Array<Array<number | null>> {
  const labels = series.map((item) => item.values.map(() => null as number | null));
  const byLine = new Map<string, { output?: number; good?: number }>();
  series.forEach((item, index) => {
    if (item.role !== "output" && item.role !== "good") return;
    const entry = byLine.get(item.lineKey) ?? {};
    if (item.role === "output") entry.output = index;
    else entry.good = index;
    byLine.set(item.lineKey, entry);
  });

  const pointCount = series[0]?.values.length ?? 0;
  for (const indices of byLine.values()) {
    const outputSeries = indices.output !== undefined ? series[indices.output] : undefined;
    const goodSeries = indices.good !== undefined ? series[indices.good] : undefined;
    const outputVisible = Boolean(outputSeries && !hiddenKeys.has(outputSeries.key));
    const goodVisible = Boolean(goodSeries && !hiddenKeys.has(goodSeries.key));
    for (let i = 0; i < pointCount; i += 1) {
      const metric = pointLabelMetric({
        outputVisible,
        goodVisible,
        outputValue: outputSeries?.values[i],
        goodValue: goodSeries?.values[i],
      });
      if (metric === "output" && indices.output !== undefined) {
        labels[indices.output]![i] = outputSeries!.values[i]!;
      } else if (metric === "good" && indices.good !== undefined) {
        labels[indices.good]![i] = goodSeries!.values[i]!;
      }
    }
  }
  return labels;
}

/** Stroke color for an assembly-line index (0-based). Same for every metric on that line. */
export function assemblyLineColor(lineIndex: number): string {
  return ASSEMBLY_LINE_COLORS[Math.max(0, lineIndex) % ASSEMBLY_LINE_COLORS.length]!;
}

/**
 * Dash depends only on metric role: PLAN is dashed; OUTPUT, GOOD, and SCRAP are solid.
 * Never varies by assembly-line index.
 */
export function metricStrokeDash(role: AssemblyTrendMetric): string | undefined {
  return role === "plan" ? PLAN_STROKE_DASH : undefined;
}

function groupSeriesByLine(series: AssemblyTrendSeries[]): LineControlGroup[] {
  const groups: LineControlGroup[] = [];
  const indexByKey = new Map<string, number>();
  for (const item of series) {
    let groupIndex = indexByKey.get(item.lineKey);
    if (groupIndex === undefined) {
      groupIndex = groups.length;
      indexByKey.set(item.lineKey, groupIndex);
      groups.push({
        lineKey: item.lineKey,
        lineLabel: item.lineLabel,
        lineIndex: groupIndex,
        series: [],
      });
    }
    groups[groupIndex]!.series.push(item);
  }
  for (const group of groups) {
    group.series.sort(
      (a, b) => METRIC_ORDER.indexOf(a.role) - METRIC_ORDER.indexOf(b.role),
    );
  }
  return groups;
}

/** True when every series key for the line is currently shown. */
export function isLineFullyVisible(seriesKeys: string[], hiddenKeys: Set<string>): boolean {
  return seriesKeys.length > 0 && seriesKeys.every((key) => !hiddenKeys.has(key));
}

/**
 * Line master toggle: if all metrics are visible, hide all; otherwise show all
 * (including when only some metrics are enabled).
 */
export function toggleLineVisibility(
  seriesKeys: string[],
  hiddenKeys: Set<string>,
): Set<string> {
  const next = new Set(hiddenKeys);
  if (isLineFullyVisible(seriesKeys, next)) {
    for (const key of seriesKeys) next.add(key);
  } else {
    for (const key of seriesKeys) next.delete(key);
  }
  return next;
}

export function ShiftTrendChart({ trend, wide }: ShiftTrendChartProps) {
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(() => new Set());
  const lineGroups = useMemo(() => groupSeriesByLine(trend.series), [trend.series]);

  const visibleSeries = useMemo(
    () => trend.series.filter((series) => !hiddenKeys.has(series.key)),
    [trend.series, hiddenKeys],
  );

  const labelValues = useMemo(
    () => buildTrendLabelValues(trend.series, hiddenKeys),
    [trend.series, hiddenKeys],
  );

  const data: TrendPoint[] = trend.slotLabels.map((slot, i) => {
    const point: TrendPoint = { tick: slotStart(slot), slot };
    trend.series.forEach((series, s) => {
      point[`s${s}`] = series.values[i] ?? null;
      point[`s${s}_label`] = labelValues[s]?.[i] ?? null;
    });
    return point;
  });

  function toggleSeries(key: string) {
    setHiddenKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleLine(seriesKeys: string[]) {
    setHiddenKeys((current) => toggleLineVisibility(seriesKeys, current));
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#BFBFBF] bg-black px-1.5 py-0.5">
      <h3 className="shrink-0 truncate text-center text-sm leading-5 text-white 2xl:text-base 2xl:leading-6">
        {trend.title}
      </h3>
      {lineGroups.length > 0 ? (
        <fieldset className="mb-0.5 flex shrink-0 flex-col gap-0.5 border-0 p-0">
          <legend className="sr-only">Show or hide trend series by assembly line</legend>
          {lineGroups.map((group) => {
            const seriesKeys = group.series.map((series) => series.key);
            const lineChecked = isLineFullyVisible(seriesKeys, hiddenKeys);
            const someVisible = seriesKeys.some((key) => !hiddenKeys.has(key));
            return (
              <div
                key={group.lineKey}
                className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 px-0.5"
              >
                <label
                  title={`Show or hide all series for ${group.lineLabel}`}
                  className="flex w-[7.5rem] shrink-0 cursor-pointer items-center gap-0.5 2xl:w-36"
                >
                  <input
                    type="checkbox"
                    checked={lineChecked}
                    ref={(node) => {
                      if (node) node.indeterminate = someVisible && !lineChecked;
                    }}
                    onChange={() => toggleLine(seriesKeys)}
                    className="size-3 shrink-0 accent-[#00B0F0] 2xl:size-3.5"
                    aria-label={`Toggle all series for ${group.lineLabel}`}
                  />
                  <span
                    className={cn(
                      "truncate text-[10px] leading-4 font-semibold tracking-wide text-white uppercase 2xl:text-[11px]",
                      !someVisible && "text-[#7F7F7F]",
                    )}
                  >
                    {group.lineLabel}
                  </span>
                </label>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  {group.series.map((series) => {
                    const color = assemblyLineColor(group.lineIndex);
                    const dashed = metricStrokeDash(series.role) !== undefined;
                    const checked = !hiddenKeys.has(series.key);
                    return (
                      <label
                        key={series.key}
                        title={series.label}
                        className="flex cursor-pointer items-center gap-0.5 text-[10px] leading-4 text-[#D9D9D9] 2xl:text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSeries(series.key)}
                          className="size-3 shrink-0 accent-[#00B0F0] 2xl:size-3.5"
                        />
                        <span
                          aria-hidden
                          className="inline-block h-0.5 w-3 shrink-0"
                          style={{
                            backgroundColor: checked ? color : "#595959",
                            backgroundImage:
                              dashed && checked
                                ? `repeating-linear-gradient(90deg, ${color}, ${color} 3px, transparent 3px, transparent 6px)`
                                : undefined,
                          }}
                        />
                        <span className={cn("uppercase", !checked && "text-[#7F7F7F]")}>
                          {series.role}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </fieldset>
      ) : null}
      <div className="relative min-h-0 flex-1">
        {trend.series.length === 0 ? (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-white">
            No line output for this shift yet
          </p>
        ) : null}
        <div className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 18, right: 16, left: -8, bottom: 0 }}>
              <CartesianGrid stroke="#595959" vertical={false} />
              <XAxis
                dataKey="tick"
                interval={0}
                tick={{ fill: "#D9D9D9", fontSize: wide ? 12 : 11 }}
                axisLine={{ stroke: "#595959" }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                width={44}
                tick={{ fill: "#D9D9D9", fontSize: wide ? 12 : 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0]!.payload as TrendPoint;
                  return (
                    <div className="border border-[#00B0F0] bg-black px-3 py-2 text-xs text-white">
                      <p className="font-semibold">{point.slot}</p>
                      {visibleSeries.map((series) => {
                        const s = trend.series.indexOf(series);
                        const lineIndex =
                          lineGroups.find((group) => group.lineKey === series.lineKey)
                            ?.lineIndex ?? 0;
                        return (
                          <p
                            key={series.key}
                            style={{ color: assemblyLineColor(lineIndex) }}
                          >
                            {series.label}: {formatLabel(point[`s${s}`]) || "—"}
                          </p>
                        );
                      })}
                    </div>
                  );
                }}
              />
              {trend.series.map((series, s) => {
                if (hiddenKeys.has(series.key)) return null;
                const lineIndex =
                  lineGroups.find((group) => group.lineKey === series.lineKey)?.lineIndex ?? 0;
                const color = assemblyLineColor(lineIndex);
                const showLabels = series.role === "output" || series.role === "good";
                return (
                  <Line
                    key={series.key}
                    dataKey={`s${s}`}
                    name={series.label}
                    type="linear"
                    stroke={color}
                    strokeWidth={series.role === "output" ? 2.5 : 2}
                    strokeDasharray={metricStrokeDash(series.role)}
                    dot={false}
                    activeDot={{ r: 4 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  >
                    {showLabels ? (
                      <LabelList
                        dataKey={`s${s}_label`}
                        position="top"
                        offset={6 + lineIndex * 10}
                        fill="#FFFFFF"
                        stroke="#000000"
                        strokeWidth={2}
                        style={{ paintOrder: "stroke", fontWeight: 600 }}
                        fontSize={wide ? 12 : 11}
                        formatter={formatLabel}
                      />
                    ) : null}
                  </Line>
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
