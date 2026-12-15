import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type OpenAI from "openai";
import { z } from "zod";
import { env, modelFor, ProviderError, resolveProvider, type Provider } from "@/lib/server/env";
import { getAnthropic } from "@/lib/server/ai/anthropic";
import { friendlyError } from "@/lib/server/ai/llm";
import { mockTask } from "@/lib/server/ai/mock";
import { getOpenAI } from "@/lib/server/ai/openai";
import { AGENT_TOOLS, runTool } from "@/lib/server/agent/tools";
import type { AgentEvent } from "@/lib/agent-events";

export const maxDuration = 120;

const Body = z.object({
  goal: z.string().min(1),
  provider: z.string().optional(),
  maxSteps: z.number().int().min(1).max(15).optional(),
});

const SYSTEM =
  "You are an operations agent for a renewable-energy installer (solar, batteries, heat pumps, wallboxes) " +
  "with an AI phone assistant. Use the tools to look things up and calculate - never guess numbers. " +
  "Work step by step, call tools as needed, then give a short final answer in markdown with the key numbers. " +
  "Reply in the user's language.";

/**
 * POST /api/agent { goal, provider?, maxSteps? }
 * Streams newline-delimited JSON (one AgentEvent per line) so the UI can render a
 * live timeline. Read it with `readAgentStream()` from lib/agent-events.ts.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { goal: string }" }, { status: 400 });

  let provider: Provider;
  try {
    provider = resolveProvider(parsed.data.provider);
  } catch (err) {
    if (err instanceof ProviderError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
  const { goal, maxSteps = 8 } = parsed.data;
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      const started = Date.now();
      emit({ type: "start", provider, model: modelFor(provider) });
      try {
        const answer =
          provider === "anthropic"
            ? await runClaude(goal, maxSteps, emit, req.signal)
            : provider === "openai"
              ? await runOpenAI(goal, maxSteps, emit, req.signal)
              : await runMock(goal, emit);
        emit({ type: "final", text: answer, ms: Date.now() - started });
      } catch (err) {
        console.error("[api/agent]", err);
        emit({ type: "error", message: friendlyError(err).message });
      }
      controller.close();
    },
  });

  return new Response(body, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}

type Emit = (e: AgentEvent) => void;

/** Execute a tool and report it to the timeline. */
async function tracedTool(name: string, input: unknown, emit: Emit) {
  const id = `${name}-${Math.random().toString(36).slice(2, 8)}`;
  const title = AGENT_TOOLS.find((t) => t.name === name)?.title ?? name;
  const t0 = Date.now();
  emit({ type: "step", step: { id, title, tool: name, status: "running", input } });
  try {
    const output = await runTool(name, input);
    emit({ type: "step", step: { id, title, tool: name, status: "done", input, output, ms: Date.now() - t0 } });
    return output;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emit({
      type: "step",
      step: { id, title, tool: name, status: "error", input, output: message, ms: Date.now() - t0 },
    });
    return { error: message };
  }
}

// ---- Claude: SDK Tool Runner (+ optional remote MCP server) -----------------
async function runClaude(goal: string, maxSteps: number, emit: Emit, signal: AbortSignal) {
  const cfg = env();
  const tools: BetaToolUnion[] = AGENT_TOOLS.map((t) =>
    betaZodTool({
      name: t.name,
      description: t.description,
      inputSchema: t.schema,
      run: async (input) => JSON.stringify(await tracedTool(t.name, input, emit)),
    }),
  );

  // Optional: connect a remote MCP server (e.g. a partner's MCP endpoint) - Anthropic
  // connects to it server-side, so its tools show up next to ours.
  //
  // Partner tools can act on the real world (Needle's send LinkedIn messages), so nothing
  // is enabled until you name it in MCP_ALLOWED_TOOLS ("a,b,c", or "*" for everything).
  const mcpConfigured = process.env.MCP_SERVER_URL?.trim();
  const allowed = (process.env.MCP_ALLOWED_TOOLS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const mcpUrl = allowed.length ? mcpConfigured : undefined;
  if (mcpConfigured && !mcpUrl) {
    emit({
      type: "thought",
      text: "MCP_SERVER_URL is set but MCP_ALLOWED_TOOLS is empty, so partner tools are off. List the tool names to enable.",
    });
  }
  const mcp = mcpUrl
    ? {
        mcp_servers: [
          {
            type: "url" as const,
            url: mcpUrl,
            name: process.env.MCP_SERVER_NAME?.trim() || "partner-mcp",
            ...(process.env.MCP_SERVER_TOKEN?.trim()
              ? { authorization_token: process.env.MCP_SERVER_TOKEN.trim() }
              : {}),
          },
        ],
      }
    : {};
  if (mcpUrl) {
    tools.push({
      type: "mcp_toolset",
      mcp_server_name: process.env.MCP_SERVER_NAME?.trim() || "partner-mcp",
      ...(allowed.includes("*")
        ? {}
        : {
            default_config: { enabled: false },
            configs: Object.fromEntries(allowed.map((name) => [name, { enabled: true }])),
          }),
    });
  }

  const run = async (withFallbacks: boolean) => {
    const betas = [
      ...(withFallbacks ? ["server-side-fallback-2026-07-01"] : []),
      ...(mcpUrl ? ["mcp-client-2025-11-20"] : []),
    ];
    const runner = getAnthropic().beta.messages.toolRunner(
      {
        model: cfg.anthropicModel,
        max_tokens: 16000,
        system: SYSTEM,
        messages: [{ role: "user", content: goal }],
        tools,
        output_config: { effort: cfg.anthropicEffort },
        max_iterations: maxSteps,
        ...(betas.length ? { betas } : {}),
        ...(withFallbacks ? { fallbacks: "default" as const } : {}),
        ...mcp,
      },
      { signal },
    );

    let answer = "";
    for await (const message of runner) {
      if (message.stop_reason === "refusal") return "_Claude declined this request._";
      for (const block of message.content) {
        if (block.type === "text" && block.text.trim()) {
          emit({ type: "thought", text: block.text });
          answer = block.text;
        } else if (block.type === "mcp_tool_use") {
          emit({
            type: "step",
            step: {
              id: block.id,
              title: `MCP: ${block.name}`,
              tool: block.name,
              status: "running",
              input: block.input,
            },
          });
        } else if (block.type === "mcp_tool_result") {
          const output =
            typeof block.content === "string" ? block.content : block.content.map((c) => c.text).join("\n");
          emit({
            type: "step",
            step: {
              id: block.tool_use_id,
              title: "MCP result",
              tool: "mcp",
              status: block.is_error ? "error" : "done",
              output,
            },
          });
        }
      }
      // A tool turn's text is a progress note; only the last turn's text is the answer.
      if (message.stop_reason === "tool_use") answer = "";
    }
    return answer || "_Agent stopped without a final answer (step limit reached?)._";
  };

  const useFallbacks = cfg.anthropicFallbacks !== "off";
  try {
    return await run(useFallbacks);
  } catch (err) {
    if (useFallbacks && err instanceof Anthropic.BadRequestError) {
      console.warn("[api/agent] retrying without fallbacks:", err.message);
      return run(false);
    }
    throw err;
  }
}

// ---- OpenAI: classic function-calling loop -----------------------------------
async function runOpenAI(goal: string, maxSteps: number, emit: Emit, signal: AbortSignal) {
  const tools: OpenAI.Chat.ChatCompletionTool[] = AGENT_TOOLS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: z.toJSONSchema(t.schema) as Record<string, unknown>,
    },
  }));
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: goal },
  ];
  for (let i = 0; i < maxSteps; i++) {
    const res = await getOpenAI().chat.completions.create({ model: env().openaiModel, messages, tools }, { signal });
    const msg = res.choices[0]?.message;
    if (!msg) break;
    messages.push(msg);
    const calls = (msg.tool_calls ?? []).filter((c) => c.type === "function");
    if (!calls.length) return msg.content ?? "";
    if (msg.content) emit({ type: "thought", text: msg.content });
    for (const call of calls) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = {};
      }
      const output = await tracedTool(call.function.name, args, emit);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(output) });
    }
  }
  return "_Agent stopped: step limit reached._";
}

// ---- Mock: scripted but uses the REAL tools, so the timeline is honest ------
async function runMock(goal: string, emit: Emit) {
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const lead = mockTask("solar_lead", goal);
  emit({ type: "thought", text: "I'll check our docs, size the system, then log the lead. (mock mode)" });
  await pause(350);
  const docs = (await tracedTool("search_knowledge_base", { query: "battery sizing quote pv" }, emit)) as {
    title: string;
  }[];
  await pause(350);
  const sizing = (await tracedTool(
    "size_pv_system",
    {
      annual_consumption_kwh: lead.annual_consumption_kwh,
      roof_area_m2: lead.roof_area_m2,
      orientation: lead.roof_orientation,
      battery: lead.interested_in.includes("battery"),
      heat_pump: lead.interested_in.includes("heat_pump"),
      ev_charger: lead.interested_in.includes("ev_charger"),
    },
    emit,
  )) as ReturnType<typeof import("@/lib/energy").sizePvSystem>;
  await pause(350);
  await tracedTool(
    "create_crm_lead",
    {
      name: lead.customer_name,
      city: lead.city,
      product: "PV + Battery",
      estimated_value_eur: sizing.costEur,
      notes: lead.summary,
    },
    emit,
  );
  await pause(250);
  return [
    `**Recommendation:** ${sizing.kwp} kWp PV (${sizing.panels} × ${sizing.panelWatt} W)` +
      (sizing.batteryKwh ? ` + ${sizing.batteryKwh} kWh battery` : ""),
    "",
    `- Yield ≈ **${sizing.annualYieldKwh.toLocaleString("en")} kWh/yr**, autarky ≈ **${sizing.autarkyPct}%**`,
    `- Savings ≈ **€${sizing.annualSavingsEur.toLocaleString("en")}/yr**, payback ≈ **${sizing.paybackYears} years**`,
    `- Sources: ${docs.map((d) => d.title).join("; ") || "none"}`,
    "",
    "_Mock mode: add an API key for real tool-calling._",
  ].join("\n");
}
