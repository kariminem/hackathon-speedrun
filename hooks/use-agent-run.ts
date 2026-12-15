"use client";

import { useCallback, useRef, useState } from "react";
import type { AgentStep } from "@/lib/agent-events";

/**
 * Run a code-defined workflow step by step and track status for <AgentTimeline/>.
 *
 *   const wf = useAgentRun();
 *   await wf.run([
 *     { id: "extract", title: "Extract lead", run: (ctx) => postJson("/api/generate", {...}) },
 *     { id: "size",    title: "Size system",  run: (ctx) => sizePvSystem(ctx.extract.data) },
 *   ]);
 *
 * Each step receives `ctx` = outputs of all previous steps keyed by id.
 * A step can return { skip: true } to mark itself skipped.
 */

export type WorkflowStep = {
  id: string;
  title: string;
  description?: string;
  tool?: string;
  run: (ctx: Record<string, unknown>, signal: AbortSignal) => Promise<unknown> | unknown;
};

export function useAgentRun() {
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ctx, setCtx] = useState<Record<string, unknown>>({});
  const abortRef = useRef<AbortController | null>(null);

  const patch = (id: string, p: Partial<AgentStep>) =>
    setSteps((all) => all.map((s) => (s.id === id ? { ...s, ...p } : s)));

  const run = useCallback(async (defs: WorkflowStep[], initial: Record<string, unknown> = {}) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setError(null);
    setRunning(true);
    setSteps(defs.map(({ id, title, description, tool }) => ({ id, title, description, tool, status: "pending" })));
    const context: Record<string, unknown> = { ...initial };
    setCtx(context);
    try {
      for (const def of defs) {
        if (ctrl.signal.aborted) throw new DOMException("Aborted", "AbortError");
        const t0 = performance.now();
        patch(def.id, { status: "running" });
        try {
          const output = await def.run(context, ctrl.signal);
          const skipped = !!output && typeof output === "object" && (output as { skip?: boolean }).skip === true;
          context[def.id] = output;
          setCtx({ ...context });
          patch(def.id, { status: skipped ? "skipped" : "done", output, ms: Math.round(performance.now() - t0) });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          patch(def.id, { status: "error", output: message, ms: Math.round(performance.now() - t0) });
          throw err;
        }
      }
      return context;
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof Error ? err.message : String(err));
      }
      return null;
    } finally {
      setRunning(false);
    }
  }, []);

  const cancel = useCallback(() => abortRef.current?.abort(), []);
  const reset = useCallback(() => {
    abortRef.current?.abort();
    setSteps([]);
    setCtx({});
    setError(null);
  }, []);

  return { steps, setSteps, running, error, ctx, run, cancel, reset };
}
