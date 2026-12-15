"use client";

import { Check, ChevronRight, Circle, Loader2, Minus, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { AgentStep, StepStatus } from "@/lib/agent-events";
import { fmtMs } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS: Record<StepStatus, { icon: typeof Check; label: string; dot: string; text: string }> = {
  pending: { icon: Circle, label: "Pending", dot: "border-muted-foreground/40 text-muted-foreground", text: "text-muted-foreground" },
  running: { icon: Loader2, label: "Running", dot: "border-[#338ced] text-[#338ced]", text: "text-[#7db6f3]" },
  done: { icon: Check, label: "Done", dot: "border-[#53c556] bg-[#53c556]/15 text-[#53c556]", text: "text-[#53c556]" },
  error: { icon: X, label: "Failed", dot: "border-[#eb6263] bg-[#eb6263]/15 text-[#eb6263]", text: "text-[#eb6263]" },
  skipped: { icon: Minus, label: "Skipped", dot: "border-muted-foreground/40 text-muted-foreground", text: "text-muted-foreground" },
};

export function JsonView({ value, className }: { value: unknown; className?: string }) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return <pre className={cn("max-h-64 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap", className)}>{text}</pre>;
}

function StepItem({ step, last }: { step: AgentStep; last: boolean }) {
  const [open, setOpen] = useState(false);
  const s = STATUS[step.status];
  const Icon = s.icon;
  const hasDetail = step.input !== undefined || step.output !== undefined;
  return (
    <li className="relative pb-5 pl-9 last:pb-0">
      {!last && <span className="absolute top-7 bottom-0 left-[13px] w-px bg-border" aria-hidden />}
      <span className={cn("absolute top-0.5 left-0 flex size-[27px] items-center justify-center rounded-full border-2 bg-background", s.dot)}>
        <Icon className={cn("size-3.5", step.status === "running" && "animate-spin")} strokeWidth={3} />
      </span>
      <button
        type="button"
        disabled={!hasDetail}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-left disabled:cursor-default"
      >
        <span className="font-medium">{step.title}</span>
        {step.tool && <Badge variant="outline" className="font-mono text-[10px] font-normal">{step.tool}</Badge>}
        <span className={cn("text-xs", s.text)}>{s.label}</span>
        {step.ms != null && <span className="text-xs text-muted-foreground tabular-nums">· {fmtMs(step.ms)}</span>}
        {hasDetail && <ChevronRight className={cn("ml-auto size-4 text-muted-foreground transition-transform", open && "rotate-90")} />}
      </button>
      {step.description && <p className="mt-0.5 text-xs text-muted-foreground">{step.description}</p>}
      {open && hasDetail && (
        <div className="mt-2 grid gap-2">
          {step.input !== undefined && (
            <div>
              <div className="mb-1 text-[10px] tracking-wide text-muted-foreground uppercase">Input</div>
              <JsonView value={step.input} />
            </div>
          )}
          {step.output !== undefined && (
            <div>
              <div className="mb-1 text-[10px] tracking-wide text-muted-foreground uppercase">Output</div>
              <JsonView value={step.output} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Vertical status timeline for agent runs / workflows.
 *   <AgentTimeline steps={[{ id, title, status: "running", tool: "llm", input, output, ms }]} />
 * Click a step to inspect its input/output JSON.
 */
export function AgentTimeline({ steps, empty, className }: { steps: AgentStep[]; empty?: React.ReactNode; className?: string }) {
  if (!steps.length) return <div className={cn("py-10 text-center text-sm text-muted-foreground", className)}>{empty ?? "No steps yet."}</div>;
  return (
    <ol className={cn("text-sm", className)}>
      {steps.map((s, i) => (
        <StepItem key={s.id} step={s} last={i === steps.length - 1} />
      ))}
    </ol>
  );
}

/** Merge a streamed step update into a list (insert or replace by id). */
export function upsertStep(steps: AgentStep[], step: AgentStep): AgentStep[] {
  const i = steps.findIndex((s) => s.id === step.id);
  if (i === -1) return [...steps, step];
  const next = steps.slice();
  next[i] = { ...next[i], ...step };
  return next;
}
