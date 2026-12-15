"use client";

import { RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Actions, Summary, Transcript } from "@/components/call/call-parts";
import { PageIntro } from "@/components/page-intro";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useJson } from "@/hooks/use-json";
import { callStats, handedOver, SOURCE_LABEL, type CallRecord } from "@/lib/calls";
import { fmtDuration, fmtMs, timeAgo } from "@/lib/format";

const outcome = (c: CallRecord) => {
  if (handedOver(c)) return "Handed to a person";
  if (!c.summary || c.summary.resolved === null) return "Not rated";
  return c.summary.resolved ? "Solved by the agent" : "Needs follow-up";
};

export default function CallsPage() {
  const [samples, setSamples] = useState(true);
  const [open, setOpen] = useState<CallRecord | null>(null);
  const { data, loading, error, reload } = useJson<{ calls: CallRecord[] }>(`/api/calls?samples=${samples ? 1 : 0}`);
  const calls = data?.calls ?? [];
  const own = calls.filter((c) => c.source !== "sample").length;
  const stats = callStats(calls);
  const basis = own === calls.length ? "your calls" : "samples included";

  const clear = async () => {
    const res = await fetch("/api/calls", { method: "DELETE" });
    if (res.ok) toast.success("Your calls were deleted");
    else toast.error("Could not delete the calls");
    reload();
  };

  const tiles = [
    { label: "Calls", value: String(stats.total), hint: `${own} of them yours` },
    {
      label: "Solved without a person",
      value: stats.solvedPct === null ? "–" : `${Math.round(stats.solvedPct)}%`,
      hint: `rated calls, ${basis}`,
    },
    {
      label: "Average length",
      value: stats.avgDurationSec === null ? "–" : fmtDuration(stats.avgDurationSec),
      hint: basis,
    },
    {
      label: "Typical answer time",
      value: stats.medianResponseMs === null ? "–" : fmtMs(stats.medianResponseMs),
      hint: "measured in the browser, live calls only",
    },
  ];

  return (
    <>
      <PageIntro title="Calls" description="Every finished call with its summary, transcript and what the agent did.">
        <div className="flex items-center gap-2">
          <Switch id="samples" checked={samples} onCheckedChange={setSamples} />
          <Label htmlFor="samples">Show samples</Label>
        </div>
        <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
          <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
        </Button>
        <Button variant="outline" size="sm" onClick={clear} disabled={!own}>
          <Trash2 /> Delete mine
        </Button>
      </PageIntro>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Could not load the calls</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="gap-1 py-4">
            <CardHeader className="px-4">
              <CardDescription className="text-xs">{t.label}</CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {data ? t.value : <Skeleton className="h-8 w-20" />}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground px-4 text-xs">{t.hint}</CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Call log</CardTitle>
          <CardDescription>Open a call to read it.</CardDescription>
        </CardHeader>
        <CardContent>
          {!data ? (
            <Skeleton className="h-48 w-full" />
          ) : calls.length === 0 ? (
            <p className="text-muted-foreground py-12 text-center text-sm">
              No calls yet. Make one on the Live call page.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Topic</TableHead>
                  <TableHead className="hidden md:table-cell">Scenario</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead className="hidden sm:table-cell">Length</TableHead>
                  <TableHead className="hidden sm:table-cell">When</TableHead>
                  <TableHead>Source</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {calls.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="max-w-56 truncate font-medium">
                      <button type="button" className="max-w-full truncate hover:underline" onClick={() => setOpen(c)}>
                        {c.summary?.topic || "No topic"}
                      </button>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden md:table-cell">{c.scenario}</TableCell>
                    <TableCell>{outcome(c)}</TableCell>
                    <TableCell className="hidden tabular-nums sm:table-cell">{fmtDuration(c.durationSec)}</TableCell>
                    <TableCell className="text-muted-foreground hidden sm:table-cell">{timeAgo(c.startedAt)}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{SOURCE_LABEL[c.source]}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>{open.summary?.topic || "Call"}</SheetTitle>
                <SheetDescription>
                  {open.scenario} · {fmtDuration(open.durationSec)} · {SOURCE_LABEL[open.source]}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-6 px-4 pb-6">
                {open.summary ? (
                  <Summary summary={open.summary} />
                ) : (
                  <p className="text-muted-foreground text-sm">This call has no summary.</p>
                )}
                {Object.keys(open.details).length > 0 && (
                  <section>
                    <h3 className="mb-2 text-sm font-medium">Details</h3>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                      {Object.entries(open.details).map(([k, v]) => (
                        <div key={k} className="contents">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="wrap-anywhere">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
                <section>
                  <h3 className="mb-2 text-sm font-medium">What the agent did</h3>
                  <Actions
                    items={open.actions.map((a, i) => ({ key: String(i), ...a }))}
                    empty="Nothing besides talking."
                  />
                </section>
                <section>
                  <h3 className="mb-2 text-sm font-medium">Transcript</h3>
                  <Transcript lines={open.transcript.map((t, i) => ({ key: String(i), ...t }))} />
                </section>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
