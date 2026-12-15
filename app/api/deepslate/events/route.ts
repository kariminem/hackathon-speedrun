import { z } from "zod";
import type { CallRecord } from "@/lib/calls";
import { SCENARIOS } from "@/lib/scenarios";
import { upsertCall } from "@/lib/server/calls-store";
import { TOOLS_BY_NAME } from "@/lib/server/tools";
import { webhookAllowed } from "@/lib/server/webhook-auth";

/**
 * POST /api/deepslate/events - "call event hook" for calls that run on Deepslate's platform.
 * call_concluded carries transcript and summaries, and the call then shows up on the Calls page.
 * Deliveries can repeat, so calls are stored by id. The audio recording is dropped on purpose.
 * https://docs.deepslate.eu/api-reference/call-event-hooks
 */
const Message = z.object({
  type: z.string(),
  role: z.string().optional(),
  text: z.string().nullish(),
  callId: z.string().nullish(),
  toolName: z.string().nullish(),
  parameters: z.unknown().optional(),
});

const Body = z.object({
  type: z.enum(["call_started", "call_concluded"]),
  callId: z.string(),
  startedAt: z.number().nullish(),
  endedAt: z.number().nullish(),
  shortSummary: z.string().nullish(),
  summary: z.string().nullish(),
  messages: z.array(Message).default([]),
});

const parseJson = (s?: string | null): unknown => {
  try {
    return JSON.parse(s ?? "");
  } catch {
    return s ?? null;
  }
};

export async function POST(req: Request) {
  if (!webhookAllowed(req)) return Response.json({ error: "Wrong or missing token" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Not a Deepslate call event" }, { status: 400 });
  const e = parsed.data;
  if (e.type === "call_started") return Response.json({ ok: true });

  const labels = new Map(SCENARIOS.flatMap((s) => s.fields.map((f) => [f.key, f.label] as const)));
  const details: CallRecord["details"] = {};
  const actions: CallRecord["actions"] = [];
  for (const m of e.messages) {
    if (m.type !== "tool_call" || !m.toolName) continue;
    const input = (m.parameters ?? {}) as Record<string, unknown>;
    if (m.toolName === "save_detail") {
      const key = String(input.field ?? "");
      if (key) details[labels.get(key) ?? key] = String(input.value ?? "");
      continue;
    }
    const answer = e.messages.find((r) => r.type === "tool_result" && r.callId === m.callId);
    const title = TOOLS_BY_NAME.get(m.toolName)?.title ?? m.toolName;
    actions.push({ title, name: m.toolName, input, result: parseJson(answer?.text) });
  }

  const start = e.startedAt ?? Date.now();
  await upsertCall({
    id: e.callId,
    source: "deepslate",
    scenario: "Deepslate assistant",
    startedAt: new Date(start).toISOString(),
    durationSec: Math.max(0, Math.round(((e.endedAt ?? start) - start) / 1000)),
    transcript: e.messages
      .filter((m) => m.type === "text" && m.text && (m.role === "USER" || m.role === "ASSISTANT"))
      .map((m) => ({ who: m.role === "USER" ? ("caller" as const) : ("agent" as const), text: m.text! })),
    details,
    actions,
    responseMs: [],
    summary:
      e.summary || e.shortSummary
        ? {
            summary: e.summary ?? e.shortSummary ?? "",
            topic: e.shortSummary ?? "",
            mood: null, // Deepslate's webhook does not rate the call
            resolved: null,
            next_steps: [],
          }
        : null,
  });
  return Response.json({ ok: true });
}
