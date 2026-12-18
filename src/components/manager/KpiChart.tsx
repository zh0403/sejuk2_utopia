"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface LeaderboardRow {
  technician_id: string;
  name: string;
  branch: string;
  jobs_completed: number;
  total_amount: number;
  postponed_count: number;
  flagged_count: number;
  avg_ticket: number;
}

export function KpiChart({ data }: { data: LeaderboardRow[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center text-xs text-slate-400">
        No technician data for this period.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#475569" }} />
          <YAxis
            yAxisId="left"
            allowDecimals={false}
            tick={{ fontSize: 12, fill: "#475569" }}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickFormatter={(v) => `RM${v}`}
          />
          <Tooltip
            contentStyle={{
              borderRadius: "12px",
              borderColor: "#e2e8f0",
              fontSize: "12px",
            }}
            formatter={(value: number, name: string) =>
              name === "Revenue (RM)"
                ? [`RM ${Number(value).toFixed(2)}`, name]
                : [value, name]
            }
          />
          <Bar
            yAxisId="left"
            dataKey="jobs_completed"
            name="Jobs Completed"
            fill="#0284c7"
            radius={[6, 6, 0, 0]}
            maxBarSize={38}
          />
          <Bar
            yAxisId="right"
            dataKey="total_amount"
            name="Revenue (RM)"
            fill="#10b981"
            radius={[6, 6, 0, 0]}
            maxBarSize={38}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
