"use client";

import { Mail, Play, RotateCcw, Square } from "lucide-react";
import { useState } from "react";
import { ProviderSelect, type ProviderChoice } from "@/components/provider-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useAgentRun, type WorkflowStep } from "@/hooks/use-agent-run";
import { postJson } from "@/hooks/use-json";
import { sizePvSystem, type SizingResult } from "@/lib/energy";
import { fmtCurrency, fmtNumber } from "@/lib/format";
import type { KbHit } from "@/lib/knowledge-base";
import type { Proposal, SolarLead } from "@/lib/tasks";
import { AgentTimeline, JsonView } from "./agent-timeline";

const SAMPLE =
  "Hallo, hier ist Anna Weber aus Potsdam. Wir haben ein Einfamilienhaus mit etwa 45 m² Süddach und verbrauchen rund 4.500 kWh im Jahr. " +
  "Wir interessieren uns für eine Solaranlage mit Speicher und vielleicht später eine Wallbox. Budget so um die 20.000 Euro. " +
  "Können Sie mich zurückrufen? Meine Nummer ist 0151 2345 6789.";

type Gen<T> = { data: T; provider: string; model: string; ms: number };

/**
 * Deterministic multi-step workflow (code decides the steps, LLM does the fuzzy parts).
 * This is the most reliable shape for a live demo: same steps every time, each one visible.
 */
export function LeadWorkflow() {
  const [input, setInput] = useState(SAMPLE);
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const wf = useAgentRun();

  const steps: WorkflowStep[] = [
    {
      id: "extract",
      title: "Extract lead from transcript",
      tool: "llm · solar_lead",
      description: "Structured JSON via /api/generate (Zod-validated).",
      run: (_ctx, signal) => postJson<Gen<SolarLead>>("/api/generate", { task: "solar_lead", input, provider }, signal),
    },
    {
      id: "size",
      title: "Size PV + battery",
      tool: "calculate",
      description: "Deterministic calculation in lib/energy.ts. No LLM, no hallucinated numbers.",
      run: (ctx) => {
        const lead = (ctx.extract as Gen<SolarLead>).data;
        return sizePvSystem({
          annualConsumptionKwh: lead.annual_consumption_kwh,
          roofAreaM2: lead.roof_area_m2,
          orientation: lead.roof_orientation,
          wantsBattery: lead.interested_in.includes("battery"),
          wantsHeatPump: lead.interested_in.includes("heat_pump"),
          wantsEvCharger: lead.interested_in.includes("ev_charger"),
        });
      },
    },
    {
      id: "search",
      title: "Search knowledge base",
      tool: "search",
      description: "RAG stand-in: keyword search over company docs (swap for a real retrieval API).",
      run: async (ctx, signal) => {
        const lead = (ctx.extract as Gen<SolarLead>).data;
        const q = ["quote", ...lead.interested_in.map((i) => i.replace("_", " "))].join(" ");
        const res = await fetch(`/api/mock-data?type=search&count=3&q=${encodeURIComponent(q)}`, { signal });
        return (await res.json()) as KbHit[];
      },
    },
    {
      id: "proposal",
      title: "Draft proposal email",
      tool: "llm · proposal",
      description: "LLM writes the email using ONLY the computed numbers.",
      run: (ctx, signal) => {
        const lead = (ctx.extract as Gen<SolarLead>).data;
        const sizing = ctx.size as SizingResult;
        const docs = (ctx.search as KbHit[]).map((d) => d.title);
        return postJson<Gen<Proposal>>(
          "/api/generate",
          { task: "proposal", provider, input: JSON.stringify({ lead, sizing, reference_docs: docs }) },
          signal,
        );
      },
    },
  ];

  const lead = (wf.ctx.extract as Gen<SolarLead> | undefined)?.data;
  const sizing = wf.ctx.size as SizingResult | undefined;
  const proposal = (wf.ctx.proposal as Gen<Proposal> | undefined)?.data;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Inbound call transcript</CardTitle>
            <CardDescription>Paste a call transcript, email or note (German or English), or record one on the Voice page.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={6} />
            <div className="flex flex-wrap items-center gap-2">
              {wf.running ? (
                <Button variant="secondary" onClick={wf.cancel}>
                  <Square className="fill-current" /> Cancel
                </Button>
              ) : (
                <Button onClick={() => wf.run(steps)} disabled={!input.trim()}>
                  <Play /> Run workflow
                </Button>
              )}
              <ProviderSelect value={provider} onChange={setProvider} />
              <Button variant="ghost" size="sm" onClick={() => { wf.reset(); setInput(SAMPLE); }}>
                <RotateCcw /> Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Workflow status</CardTitle>
            <CardDescription>useAgentRun() + &lt;AgentTimeline/&gt;. Click a step to inspect it.</CardDescription>
          </CardHeader>
          <CardContent>
            {wf.error && (
              <Alert variant="destructive" className="mb-4">
                <AlertTitle>Step failed</AlertTitle>
                <AlertDescription>{wf.error}</AlertDescription>
              </Alert>
            )}
            <AgentTimeline steps={wf.steps} empty="Press Run workflow." />
          </CardContent>
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lead & system</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!lead ? (
              <p className="text-sm text-muted-foreground">Extracted fields appear here.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{lead.customer_name ?? "Unknown name"}</Badge>
                  {lead.city && <Badge variant="outline">{lead.city}</Badge>}
                  {lead.interested_in.map((i) => (
                    <Badge key={i} variant="outline">{i.replace("_", " ")}</Badge>
                  ))}
                  <Badge variant="outline">urgency: {lead.urgency}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">{lead.summary}</p>
              </>
            )}
            {sizing && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  ["PV size", `${sizing.kwp} kWp`],
                  ["Panels", `${sizing.panels} × ${sizing.panelWatt} W`],
                  ["Battery", sizing.batteryKwh ? `${sizing.batteryKwh} kWh` : "none"],
                  ["Yield", `${fmtNumber(sizing.annualYieldKwh)} kWh/yr`],
                  ["Savings", `${fmtCurrency(sizing.annualSavingsEur)}/yr`],
                  ["Payback", `${sizing.paybackYears} yrs`],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg border bg-muted/30 p-2.5">
                    <div className="text-[10px] text-muted-foreground uppercase">{k}</div>
                    <div className="font-semibold tabular-nums">{v}</div>
                  </div>
                ))}
              </div>
            )}
            {sizing && sizing.assumptions.length > 0 && (
              <ul className="ml-4 list-disc text-xs text-muted-foreground">
                {sizing.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="size-4" /> Proposal draft
            </CardTitle>
            <CardDescription>Human-in-the-loop: review before sending.</CardDescription>
          </CardHeader>
          <CardContent>
            {proposal ? (
              <div className="space-y-3 rounded-lg border bg-background p-4 text-sm">
                <div className="border-b pb-2 font-medium">Subject: {proposal.subject}</div>
                <p>{proposal.greeting}</p>
                {proposal.body_paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                <ul className="ml-5 list-disc">
                  {proposal.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                <p className="font-medium">{proposal.call_to_action}</p>
                <p className="text-muted-foreground">{proposal.sign_off}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">The drafted email appears here.</p>
            )}
            {lead && (
              <details className="mt-4">
                <summary className="cursor-pointer text-xs text-muted-foreground">Raw extracted JSON</summary>
                <JsonView value={lead} className="mt-2" />
              </details>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
