"use client";

import { useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtCurrency, fmtNumber } from "@/lib/format";
import type { HourlyPoint, MonthlyEnergy } from "@/lib/mock-data";

/*
 * Chart conventions (see the dataviz notes in README):
 *  - one y-axis per chart; same unit for every series
 *  - colours by entity, fixed order: production/solar = chart-1 (blue), consumption/load = chart-2 (orange)
 *  - 2px lines, recessive grid, tooltip on hover, legend for 2+ series + direct end labels
 *  - every chart has a Table view (accessibility + people who want the numbers)
 */

const AXIS = { tickLine: false, axisLine: false, tick: { fill: "var(--chart-axis)", fontSize: 11 } } as const;

type Column<T> = { key: keyof T; label: string; format?: (v: number) => string };

export function ChartCard<T extends Record<string, string | number>>({
  title,
  description,
  data,
  columns,
  children,
  height = 260,
}: {
  title: string;
  description?: string;
  data: T[];
  columns: Column<T>[];
  children: ReactNode;
  height?: number;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        <CardAction>
          <Tabs value={view} onValueChange={(v) => setView(v as "chart" | "table")}>
            <TabsList className="h-8">
              <TabsTrigger value="chart" className="text-xs">Chart</TabsTrigger>
              <TabsTrigger value="table" className="text-xs">Table</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent>
        {view === "chart" ? (
          <div style={{ height }}>{children}</div>
        ) : (
          <div className="overflow-auto rounded-md border" style={{ maxHeight: height }}>
            <Table>
              <TableHeader>
                <TableRow>
                  {columns.map((c) => (
                    <TableHead key={String(c.key)} className="text-xs">{c.label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((row, i) => (
                  <TableRow key={i}>
                    {columns.map((c) => {
                      const v = row[c.key];
                      return (
                        <TableCell key={String(c.key)} className="text-xs tabular-nums">
                          {typeof v === "number" && c.format ? c.format(v) : String(v)}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ChartSkeleton({ height = 260 }: { height?: number }) {
  return (
    <Card>
      <CardHeader className="gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3 w-56" />
      </CardHeader>
      <CardContent>
        <Skeleton className="w-full" style={{ height }} />
      </CardContent>
    </Card>
  );
}

/** Direct label at the last point of a line (selective labels, not one per point). */
function endLabel(name: string, color: string, lastIndex: number) {
  function EndLabel(props: { x?: number | string; y?: number | string; index?: number }) {
    if (props.index !== lastIndex || props.x == null || props.y == null) return null;
    return (
      <g>
        <circle cx={Number(props.x)} cy={Number(props.y)} r={4} fill={color} stroke="var(--card)" strokeWidth={2} />
        <text x={Number(props.x) - 8} y={Number(props.y) - 10} textAnchor="end" fontSize={11} fill="var(--foreground)">
          {name}
        </text>
      </g>
    );
  }
  return EndLabel;
}

const energyConfig = {
  production: { label: "Production", color: "var(--chart-1)" },
  consumption: { label: "Consumption", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function EnergyChart({ data }: { data: MonthlyEnergy[] }) {
  const last = data.length - 1;
  return (
    <ChartCard
      title="Fleet energy, last 12 months"
      description="Production vs consumption · MWh"
      data={data}
      columns={[
        { key: "month", label: "Month" },
        { key: "production", label: "Production (MWh)", format: (v) => fmtNumber(v) },
        { key: "consumption", label: "Consumption (MWh)", format: (v) => fmtNumber(v) },
      ]}
    >
      <ChartContainer config={energyConfig} className="h-full w-full">
        <LineChart data={data} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" {...AXIS} tickMargin={8} />
          <YAxis {...AXIS} width={44} tickFormatter={(v) => fmtNumber(v)} />
          <ChartTooltip cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "3 3" }} content={<ChartTooltipContent indicator="line" />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Line dataKey="production" type="monotone" stroke="var(--color-production)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}>
            <LabelList content={endLabel("Production", "var(--color-production)", last)} />
          </Line>
          <Line dataKey="consumption" type="monotone" stroke="var(--color-consumption)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}>
            <LabelList content={endLabel("Consumption", "var(--color-consumption)", last)} />
          </Line>
        </LineChart>
      </ChartContainer>
    </ChartCard>
  );
}

const hourlyConfig = {
  solar: { label: "Solar output", color: "var(--chart-1)" },
  load: { label: "Load", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function HourlyChart({ data }: { data: HourlyPoint[] }) {
  return (
    <ChartCard
      title="Today (winter day)"
      description="Fleet solar output vs load · MW"
      data={data}
      columns={[
        { key: "hour", label: "Hour" },
        { key: "solar", label: "Solar (MW)", format: (v) => v.toFixed(2) },
        { key: "load", label: "Load (MW)", format: (v) => v.toFixed(2) },
      ]}
    >
      <ChartContainer config={hourlyConfig} className="h-full w-full">
        <AreaChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="solarFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-solar)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--color-solar)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="hour" {...AXIS} interval={3} tickMargin={8} />
          <YAxis {...AXIS} width={32} />
          <ChartTooltip cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "3 3" }} content={<ChartTooltipContent indicator="line" />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Area dataKey="solar" type="monotone" stroke="var(--color-solar)" strokeWidth={2} fill="url(#solarFill)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
          <Area dataKey="load" type="monotone" stroke="var(--color-load)" strokeWidth={2} fill="transparent" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
        </AreaChart>
      </ChartContainer>
    </ChartCard>
  );
}

const pipelineConfig = { value: { label: "Pipeline value", color: "var(--chart-1)" } } satisfies ChartConfig;

export function PipelineChart({ data }: { data: { stage: string; count: number; value: number }[] }) {
  return (
    <ChartCard
      title="Pipeline by stage"
      description="Lead value · EUR"
      data={data}
      columns={[
        { key: "stage", label: "Stage" },
        { key: "count", label: "Leads", format: (v) => fmtNumber(v) },
        { key: "value", label: "Value", format: fmtCurrency },
      ]}
    >
      <ChartContainer config={pipelineConfig} className="h-full w-full">
        <BarChart data={data} margin={{ top: 20, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="stage" {...AXIS} tickMargin={8} />
          <YAxis {...AXIS} width={44} tickFormatter={(v) => fmtCurrency(v)} />
          <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={<ChartTooltipContent formatter={(v) => fmtCurrency(Number(v))} />} />
          <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]}>
            <LabelList dataKey="count" position="top" fontSize={11} fill="var(--chart-axis)" formatter={(v: unknown) => `${v} ${Number(v) === 1 ? "lead" : "leads"}`} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}
