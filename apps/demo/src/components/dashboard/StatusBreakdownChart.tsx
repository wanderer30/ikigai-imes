"use client";

import { SubmissionStatus } from "@prisma/client";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const STATUS_COLORS: Record<string, string> = {
  Done: "#22c55e",
  Pending: "#eab308",
  "Needs Revision": "#f97316",
  Cancelled: "#6b7280",
  "In Progress": "#3b82f6",
};

type DataPoint = {
  status: string;
  count: number;
  rawStatus?: SubmissionStatus;
};

type StatusBreakdownChartProps = {
  data: DataPoint[];
};

export function StatusBreakdownChart({ data }: StatusBreakdownChartProps) {
  const total = data.reduce((sum, d) => sum + d.count, 0);

  if (total === 0) {
    return (
      <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
        No submissions yet
      </div>
    );
  }

  return (
    <div>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={data}
            dataKey="count"
            nameKey="status"
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={80}
            paddingAngle={2}
          >
            {data.map((entry) => (
              <Cell
                key={entry.status}
                fill={STATUS_COLORS[entry.status] ?? "#6b7280"}
              />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const point = payload[0].payload as DataPoint;
              return (
                <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm shadow-md dark:border-gray-700 dark:bg-gray-900">
                  {point.status}: {point.count}
                </div>
              );
            }}
          />
          <text
            x="50%"
            y="50%"
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-foreground text-2xl font-semibold"
          >
            {total}
          </text>
        </PieChart>
      </ResponsiveContainer>
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
        {data.map((entry) => (
          <div key={entry.status} className="flex items-center gap-1.5 text-xs">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: STATUS_COLORS[entry.status] ?? "#6b7280" }}
            />
            <span className="text-muted-foreground">
              {entry.status} ({entry.count})
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
