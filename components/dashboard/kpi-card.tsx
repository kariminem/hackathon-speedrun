import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtCurrency, fmtNumber } from "@/lib/format";
import type { Kpi } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

function formatValue(k: Kpi) {
  if (k.format === "currency") return fmtCurrency(k.value);
  if (k.format === "percent") return `${fmtNumber(k.value, 1)}%`;
  if (k.format === "ms") return `${fmtNumber(k.value)} ms`;
  return `${fmtNumber(k.value)}${k.unit ? ` ${k.unit}` : ""}`;
}

/** Stat tile: headline number + delta (icon + sign + text, never colour alone). */
export function KpiCard({ kpi }: { kpi: Kpi }) {
  const up = kpi.delta >= 0;
  const good = up === (kpi.goodWhen === "up");
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription className="text-xs">{kpi.label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">{formatValue(kpi)}</CardTitle>
      </CardHeader>
      <CardContent className="flex items-center gap-1.5 px-4 text-xs text-muted-foreground">
        <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", good ? "text-delta-up" : "text-delta-down")}>
          <Icon className="size-3.5" aria-hidden />
          {up ? "+" : "−"}
          {Math.abs(kpi.delta).toFixed(1)}%
        </span>
        <span className="truncate" title={kpi.hint}>
          vs prev. · {kpi.hint}
        </span>
      </CardContent>
    </Card>
  );
}

export function KpiCardSkeleton() {
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="gap-2 px-4">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-7 w-24" />
      </CardHeader>
      <CardContent className="px-4">
        <Skeleton className="h-3 w-36" />
      </CardContent>
    </Card>
  );
}
