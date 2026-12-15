"use client";

import { Bot, Brain, Play, Square } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Markdown } from "@/components/markdown";
import { ProviderSelect, type ProviderChoice } from "@/components/provider-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { readAgentStream, type AgentStep } from "@/lib/agent-events";
import { fmtMs } from "@/lib/format";
import { AgentTimeline, upsertStep } from "./agent-timeline";

const GOALS = [
  "A caller from Potsdam uses 4,500 kWh/year, has a 45 m² south roof and wants solar with a battery. Size it, check our docs for battery guidance, and log the lead.",
  "Look at our last 10 voice-agent calls. Which intents fail most and what should we change?",
  "Compare our fleet's production vs consumption over the last 12 months and explain the winter gap.",
  "Ein Kunde aus Hamburg will eine Wärmepumpe und eine Wallbox. Welche Fragen muss ich stellen, und was sagen unsere Unterlagen zur Wallbox?",
];

/** Autonomous tool-calling agent: the model decides which tools to call (POST /api/agent). */
export function ToolAgent() {
  const [goal, setGoal] = useState(GOALS[0]);
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [thoughts, setThoughts] = useState<string[]>([]);
  const [answer, setAnswer] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ provider: string; model: string; ms?: number } | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const run = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSteps([]);
    setThoughts([]);
    setAnswer(null);
    setMeta(null);
    setRunning(true);
    try {
      await readAgentStream(
        { goal, provider },
        (e) => {
          if (e.type === "start") setMeta({ provider: e.provider, model: e.model });
          else if (e.type === "step") setSteps((s) => upsertStep(s, e.step));
          else if (e.type === "thought") setThoughts((t) => [...t, e.text]);
          else if (e.type === "final") {
            setAnswer(e.text);
            setMeta((m) => (m ? { ...m, ms: e.ms } : m));
          } else if (e.type === "error") toast.error(e.message);
        },
        ctrl.signal,
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Goal</CardTitle>
            <CardDescription>The model picks tools from lib/server/agent/tools.ts until it can answer.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={4} />
            <div className="flex flex-wrap gap-1.5">
              {GOALS.map((g, i) => (
                <button key={i} onClick={() => setGoal(g)} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                  Example {i + 1}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {running ? (
                <Button variant="secondary" onClick={() => abortRef.current?.abort()}>
                  <Square className="fill-current" /> Stop
                </Button>
              ) : (
                <Button onClick={run} disabled={!goal.trim()}>
                  <Play /> Run agent
                </Button>
              )}
              <ProviderSelect value={provider} onChange={setProvider} />
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="size-4" /> Answer
            </CardTitle>
            {meta && (
              <CardDescription className="flex flex-wrap gap-1.5">
                <Badge variant="outline">{meta.provider}</Badge>
                <Badge variant="outline" className="font-mono">{meta.model}</Badge>
                {meta.ms != null && <Badge variant="outline">{fmtMs(meta.ms)}</Badge>}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            {answer ? (
              <Markdown>{answer}</Markdown>
            ) : running ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Run the agent to see its answer.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base">Agent timeline</CardTitle>
          <CardDescription>Live tool calls streamed as NDJSON. Click a step for input/output.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {thoughts.length > 0 && (
            <div className="space-y-1 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              {thoughts.map((t, i) => (
                <p key={i} className="flex gap-1.5">
                  <Brain className="mt-0.5 size-3.5 shrink-0" />
                  <span>{t.length > 240 ? `${t.slice(0, 240)}…` : t}</span>
                </p>
              ))}
            </div>
          )}
          <AgentTimeline steps={steps} empty={running ? "Thinking…" : "Tool calls will appear here."} />
        </CardContent>
      </Card>
    </div>
  );
}
