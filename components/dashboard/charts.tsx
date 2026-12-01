"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDayMonth, formatPaise } from "@/lib/format";

// Single-series charts: one hue (brand indigo, validated ≥3:1 on the white card),
// thin marks, recessive grid, hover tooltips. Titles name the series, so no legend.

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };
const GRID = "var(--border)";
const SERIES = "var(--chart-1)";

const compactRupees = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

function TooltipBox({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-sm shadow-md">
      <p className="text-muted-foreground">{title}</p>
      <p className="font-semibold text-foreground tabular-nums">{value}</p>
    </div>
  );
}

export function JobsByStatusChart({ data }: { data: { label: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={340}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={GRID} strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="label" width={84} tick={AXIS_TICK} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, payload }) =>
            active && payload?.[0] ? (
              <TooltipBox title={String(payload[0].payload.label)} value={`${payload[0].value} job${payload[0].value === 1 ? "" : "s"}`} />
            ) : null
          }
        />
        <Bar dataKey="count" fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RevenueChart({ data }: { data: { day: string; paise: number }[] }) {
  const rows = data.map((d) => ({ day: d.day, rupees: d.paise / 100, paise: d.paise }));
  return (
    <ResponsiveContainer width="100%" height={340}>
      <AreaChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
        <defs>
          <linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SERIES} stopOpacity={0.18} />
            <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 3" />
        <XAxis
          dataKey="day"
          tickFormatter={(d: string) => formatDayMonth(d)}
          tick={AXIS_TICK}
          axisLine={false}
          tickLine={false}
          minTickGap={24}
        />
        <YAxis
          tickFormatter={(v: number) => `₹${compactRupees.format(v)}`}
          tick={AXIS_TICK}
          axisLine={false}
          tickLine={false}
          width={56}
          allowDecimals={false}
        />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          content={({ active, payload }) =>
            active && payload?.[0] ? (
              <TooltipBox title={formatDayMonth(String(payload[0].payload.day))} value={formatPaise(Number(payload[0].payload.paise))} />
            ) : null
          }
        />
        <Area
          type="monotone"
          dataKey="rupees"
          stroke={SERIES}
          strokeWidth={2}
          fill="url(#revenue-fill)"
          activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
