"use client";

import { Bot, CheckCircle2, CircleAlert, Hammer, Phone, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCurrency, fmtDuration, timeAgo } from "@/lib/format";
import type { Activity, Call, Lead } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

const STAGE_STYLE: Record<Lead["stage"], string> = {
  New: "border-[#338ced]/40 text-[#7db6f3]",
  Qualified: "border-[#00a888]/40 text-[#3fd1b2]",
  "Site visit": "border-[#9887ef]/40 text-[#b9adf5]",
  "Quote sent": "border-[#d28e05]/40 text-[#f0b53a]",
  Won: "border-[#53c556]/40 text-[#53c556]",
};

export function LeadsTable({ leads }: { leads: Lead[] }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">Recent leads</CardTitle>
        <CardDescription>Installer CRM (mock) · voice agent is the #1 source</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden sm:table-cell">Product</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead className="hidden md:table-cell">Source</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leads.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {l.city} · {timeAgo(l.createdAt)}
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div>{l.product}</div>
                    {l.systemKwp > 0 && <div className="text-xs text-muted-foreground">{l.systemKwp} kWp</div>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn("font-normal", STAGE_STYLE[l.stage])}>{l.stage}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{l.source}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtCurrency(l.valueEur)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

const LANG_FLAG: Record<Call["language"], string> = { de: "DE", en: "EN", fr: "FR", nl: "NL", pl: "PL" };

export function CallsList({ calls }: { calls: Call[] }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">Voice agent calls</CardTitle>
        <CardDescription>Latest calls handled end-to-end by AI</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {calls.map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
              <Phone className="size-3.5 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm">
                <span className="truncate font-medium">{c.caller}</span>
                <span className="rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground">{LANG_FLAG[c.language]}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {c.intent} · {fmtDuration(c.durationSec)} · {c.latencyMs} ms · {timeAgo(c.startedAt)}
              </div>
            </div>
            {c.resolved ? (
              <span className="inline-flex items-center gap-1 text-xs text-delta-up">
                <CheckCircle2 className="size-3.5" /> Resolved
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-[#f18a59]">
                <CircleAlert className="size-3.5" /> Escalated
              </span>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

const ACTIVITY_ICON = { call: Phone, lead: UserPlus, agent: Bot, install: Hammer } as const;

export function ActivityFeed({ items }: { items: Activity[] }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">Live activity</CardTitle>
        <CardDescription>What the agents did recently</CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[260px] pr-3">
          <ol className="relative ml-2.5 space-y-4 border-l pl-5">
            {items.map((a) => {
              const Icon = ACTIVITY_ICON[a.kind];
              return (
                <li key={a.id} className="relative">
                  <span className="absolute top-0.5 -left-[29px] flex size-4.5 items-center justify-center rounded-full border bg-background">
                    <Icon className="size-2.5 text-muted-foreground" />
                  </span>
                  <p className="text-sm">{a.text}</p>
                  <p className="text-xs text-muted-foreground">{timeAgo(a.at)}</p>
                </li>
              );
            })}
          </ol>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
