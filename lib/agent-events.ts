/**
 * Event protocol for POST /api/agent (newline-delimited JSON) + a client reader.
 * Safe to import anywhere.
 */

export type StepStatus = "pending" | "running" | "done" | "error" | "skipped";

export type AgentStep = {
  id: string;
  title: string;
  tool?: string;
  status: StepStatus;
  description?: string;
  input?: unknown;
  output?: unknown;
  ms?: number;
};

export type AgentEvent =
  | { type: "start"; provider: string; model: string }
  | { type: "thought"; text: string }
  | { type: "step"; step: AgentStep }
  | { type: "final"; text: string; ms: number }
  | { type: "error"; message: string };

/** Stream events from /api/agent. Calls onEvent for every line; resolves when done. */
export async function readAgentStream(
  body: { goal: string; provider?: string; maxSteps?: number },
  onEvent: (e: AgentEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch("/api/agent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as AgentEvent);
    }
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as AgentEvent);
}
