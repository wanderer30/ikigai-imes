"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ProductionOutputPoint } from "@/lib/dashboard/production-output-series";

type ProductionOutputChartProps = {
  data: ProductionOutputPoint[];
};

type ChartPoint = ProductionOutputPoint & { slotTick: string };

function slotTick(slotLabel: string): string {
  const start = slotLabel.split("-")[0]?.trim();
  return start || slotLabel;
}

export function ProductionOutputChart({ data }: ProductionOutputChartProps) {
  const chartData: ChartPoint[] = data.map((point) => ({
    ...point,
    slotTick: slotTick(point.slotLabel),
  }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
        <XAxis
          dataKey="slotTick"
          interval={0}
          angle={-45}
          textAnchor="end"
          height={64}
          tick={{ fill: "#9ca3af", fontSize: 10 }}
          axisLine={{ stroke: "#374151" }}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: "#9ca3af", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          cursor={{ fill: "rgba(59, 130, 246, 0.08)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const point = payload[0].payload as ChartPoint;
            return (
              <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm shadow-md dark:border-gray-700 dark:bg-gray-900">
                <p className="font-medium text-foreground">{point.slotLabel}</p>
                <p className="text-muted-foreground">
                  Plan: {point.planQty.toLocaleString()}
                </p>
                <p className="text-muted-foreground">
                  Actual: {point.actualQty.toLocaleString()}
                </p>
              </div>
            );
          }}
        />
        <Legend
          wrapperStyle={{ fontSize: 12, color: "#9ca3af" }}
          formatter={(value) => (
            <span className="text-muted-foreground">{value}</span>
          )}
        />
        <Bar
          dataKey="actualQty"
          name="Actual"
          fill="#22c55e"
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
        />
        <Line
          dataKey="planQty"
          name="Plan"
          type="monotone"
          stroke="#3b82f6"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 3 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
