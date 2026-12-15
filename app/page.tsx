"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { ChartSkeleton, EnergyChart, HourlyChart, PipelineChart } from "@/components/dashboard/charts";
import { KpiCard, KpiCardSkeleton } from "@/components/dashboard/kpi-card";
import { ActivityFeed, CallsList, LeadsTable } from "@/components/dashboard/tables";
import { PageIntro } from "@/components/page-intro";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useJson } from "@/hooks/use-json";
import type { DashboardData } from "@/lib/mock-data";

export default function DashboardPage() {
  const [seed, setSeed] = useState(42);
  // delay=500 makes the loading skeletons visible on purpose - set to 0 for instant.
  const { data, loading, error, reload } = useJson<DashboardData>(`/api/mock-data?type=dashboard&seed=${seed}&delay=500`);

  return (
    <>
      <PageIntro
        title="Operations dashboard"
        description="Solar fleet, sales pipeline and AI voice-agent performance, all from /api/mock-data. Swap the URL for a real API and keep the UI."
      >
        <Button variant="outline" size="sm" onClick={() => (seed === 42 ? setSeed(Date.now() % 1000) : reload())} disabled={loading}>
          <RefreshCw className={loading ? "animate-spin" : ""} />
          New data
        </Button>
      </PageIntro>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Could not load dashboard data</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {loading || !data
          ? Array.from({ length: 6 }, (_, i) => <KpiCardSkeleton key={i} />)
          : data.kpis.map((k) => <KpiCard key={k.id} kpi={k} />)}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {loading || !data ? (
          <>
            <ChartSkeleton />
            <ChartSkeleton />
          </>
        ) : (
          <>
            <EnergyChart data={data.energy} />
            <HourlyChart data={data.hourly} />
          </>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">{loading || !data ? <ChartSkeleton /> : <PipelineChart data={data.pipeline} />}</div>
        {loading || !data ? <ChartSkeleton /> : <ActivityFeed items={data.activity} />}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          {loading || !data ? <Skeleton className="h-[420px] w-full rounded-xl" /> : <LeadsTable leads={data.leads} />}
        </div>
        {loading || !data ? <Skeleton className="h-[420px] w-full rounded-xl" /> : <CallsList calls={data.calls} />}
      </section>
    </>
  );
}
