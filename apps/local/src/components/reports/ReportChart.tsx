"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ReportType } from "@/lib/validation/reports.schema";

type ChartPoint = { date?: string; formName?: string; name?: string; count: number };

type ReportChartProps = {
  reportType: ReportType;
  chartData: ChartPoint[];
  horizontal?: boolean;
};

export function ReportChart({ reportType, chartData, horizontal }: ReportChartProps) {
  if (chartData.length === 0) {
    return (
      <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
        No chart data for selected filters
      </div>
    );
  }

  const dataKey =
    reportType === "submissions-summary"
      ? "date"
      : reportType === "form-activity"
        ? "formName"
        : "name";

  if (horizontal || reportType === "form-activity") {
    return (
      <ResponsiveContainer width="100%" height={Math.max(220, chartData.length * 36)}>
        <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#374151" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fill: "#9ca3af", fontSize: 12 }} />
          <YAxis
            type="category"
            dataKey={dataKey}
            width={100}
            tick={{ fill: "#9ca3af", fontSize: 11 }}
          />
          <Tooltip />
          <Bar dataKey="count" fill="#3b82f6" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
        <XAxis dataKey={dataKey} tick={{ fill: "#9ca3af", fontSize: 12 }} />
        <YAxis allowDecimals={false} tick={{ fill: "#9ca3af", fontSize: 12 }} />
        <Tooltip />
        <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
