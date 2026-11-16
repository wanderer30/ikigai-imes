"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AssemblyWeekBar } from "@/lib/dashboard/assembly-board-layout";
import { formatCount } from "@/components/dashboard/board-format";

type WeeklyOutputChartProps = {
  week: AssemblyWeekBar[];
  /** Sunday production, drawn as a separate bar after Saturday only when it has a board. */
  sunday?: AssemblyWeekBar | null;
  /** TV width: full weekday names rotated 45°; tablet: three-letter names. */
  wide: boolean;
};

const WEEKDAY_BAR_COLOR = "#FFC000";
const SUNDAY_BAR_COLOR = "#00B0F0";

type WeekPoint = AssemblyWeekBar & { tick: string; value: number };

function formatLabel(value: unknown): string {
  return typeof value === "number" ? formatCount(value) : "";
}

const NICE_STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/**
 * Rounded axis maximum with ~10% headroom for the bar labels (2,970 → 4,000).
 * Never below 10, so an all-zero week still gets a real axis and its "0" labels.
 */
function niceAxisMax(dataMax: number): number {
  const target = Math.max(10, dataMax * 1.1);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = NICE_STEPS.find((s) => s * magnitude >= target) ?? 10;
  return step * magnitude;
}

/** Evenly spaced whole-number ticks from 0 to `max`. */
function axisTicks(max: number): number[] {
  const divisions = [4, 5, 3, 2].find((d) => Number.isInteger(max / d)) ?? 1;
  return Array.from({ length: divisions + 1 }, (_, i) => (max / divisions) * i);
}

export function WeeklyOutputChart({ week, sunday, wide }: WeeklyOutputChartProps) {
  const data: WeekPoint[] = [...week, ...(sunday ? [sunday] : [])].map((day) => ({
    ...day,
    tick: wide ? day.weekday : day.weekday.slice(0, 3),
    value: day.actualQty ?? 0,
  }));
  const yMax = niceAxisMax(Math.max(0, ...data.map((point) => point.value)));
  const yTicks = axisTicks(yMax);

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden px-2 pb-2 2xl:px-3">
      <h3 className="flex shrink-0 items-baseline justify-between gap-2 truncate pt-1 text-xs leading-4 font-bold text-[#FFC000] uppercase 2xl:text-sm 2xl:leading-5">
        <span className="truncate">Production This Week</span>
        {sunday ? (
          <span className="shrink-0 text-[10px] font-semibold normal-case 2xl:text-xs" style={{ color: SUNDAY_BAR_COLOR }}>
            Sunday shown separately (extra production day)
          </span>
        ) : null}
      </h3>
      <div className="relative mt-1 min-h-0 flex-1 border border-[#BFBFBF]">
        <div className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#595959" vertical={false} />
              <XAxis
                dataKey="tick"
                interval={0}
                angle={wide ? -45 : 0}
                textAnchor={wide ? "end" : "middle"}
                height={wide ? 56 : 20}
                tick={{ fill: "#D9D9D9", fontSize: wide ? 12 : 11 }}
                axisLine={{ stroke: "#595959" }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                domain={[0, yMax]}
                ticks={yTicks}
                interval={0}
                tickFormatter={(value: number) => formatCount(value)}
                width={40}
                tick={{ fill: "#D9D9D9", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "rgba(255, 192, 0, 0.08)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0]!.payload as WeekPoint;
                  return (
                    <div className="border border-[#00B0F0] bg-black px-3 py-2 text-xs text-white">
                      <p className="font-semibold">
                        {point.weekday} · {point.dayKey}
                      </p>
                      <p>
                        Actual:{" "}
                        {point.actualQty === null ? "—" : formatCount(point.actualQty)}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="value" fill={WEEKDAY_BAR_COLOR} maxBarSize={40} isAnimationActive={false}>
                {data.map((point) => (
                  <Cell
                    key={point.dayKey}
                    fill={point.weekday === "SUNDAY" ? SUNDAY_BAR_COLOR : WEEKDAY_BAR_COLOR}
                  />
                ))}
                <LabelList
                  dataKey="actualQty"
                  position="top"
                  fill="#FFFFFF"
                  fontSize={12}
                  formatter={formatLabel}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
