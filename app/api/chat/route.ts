import { createUIMessageStream, createUIMessageStreamResponse, generateId } from "ai";
import { z } from "zod";
import { modelFor, ProviderError, resolveProvider } from "@/lib/server/env";
import { friendlyError, streamChat } from "@/lib/server/ai/llm";
import { toTurns } from "@/lib/server/ai/types";

export const maxDuration = 60;

const Body = z.object({
  messages: z.array(z.unknown()),
  provider: z.string().optional(),
  system: z.string().optional(),
  /** "ui" (default) = AI SDK UI message stream for useChat; "text" = plain text stream for curl/fetch. */
  format: z.enum(["ui", "text"]).optional(),
});

const DEFAULT_SYSTEM =
  "You are a sharp, friendly assistant inside a hackathon demo app focused on renewable energy, " +
  "voice AI and AI agents. Answer concisely, use markdown (short lists, tables) when it helps, " +
  "and use concrete numbers.";

/**
 * POST /api/chat - streaming chat.
 *   useChat:  { messages: UIMessage[], provider?, system? }
 *   curl:     { messages: [{ role: "user", content: "hi" }], format: "text" }
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Expected JSON body { messages: [...] }" }, { status: 400 });
  }
  const { messages, system = DEFAULT_SYSTEM, format = "ui" } = parsed.data;

  let provider;
  try {
    provider = resolveProvider(parsed.data.provider);
  } catch (err) {
    if (err instanceof ProviderError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }

  const turns = toTurns(messages);
  if (turns.length === 0) {
    return Response.json({ error: "No user message found in `messages`." }, { status: 400 });
  }
  const model = modelFor(provider);
  const events = streamChat(provider, { system, messages: turns, signal: req.signal });

  if (format === "text") {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const ev of events) if (ev.type === "text") controller.enqueue(encoder.encode(ev.delta));
        } catch (err) {
          controller.enqueue(encoder.encode(`\n[error] ${friendlyError(err).message}`));
        }
        controller.close();
      },
    });
    return new Response(body, {
      headers: { "content-type": "text/plain; charset=utf-8", "x-ai-provider": provider, "x-ai-model": model },
    });
  }

  const stream = createUIMessageStream({
    async execute({ writer }) {
      writer.write({ type: "start", messageMetadata: { provider, model } });
      writer.write({ type: "start-step" });
      let textId: string | null = null;
      let reasoningId: string | null = null;

      for await (const ev of events) {
        if (ev.type === "reasoning") {
          if (!reasoningId) {
            reasoningId = generateId();
            writer.write({ type: "reasoning-start", id: reasoningId });
          }
          writer.write({ type: "reasoning-delta", id: reasoningId, delta: ev.delta });
          continue;
        }
        if (reasoningId) {
          writer.write({ type: "reasoning-end", id: reasoningId });
          reasoningId = null;
        }
        if (!textId) {
          textId = generateId();
          writer.write({ type: "text-start", id: textId });
        }
        writer.write({ type: "text-delta", id: textId, delta: ev.delta });
      }

      if (reasoningId) writer.write({ type: "reasoning-end", id: reasoningId });
      if (textId) writer.write({ type: "text-end", id: textId });
      writer.write({ type: "finish-step" });
      writer.write({ type: "finish", finishReason: "stop" });
    },
    onError: (err) => {
      console.error("[api/chat]", err);
      return friendlyError(err).message;
    },
  });

  return createUIMessageStreamResponse({
    stream,
    headers: { "x-ai-provider": provider, "x-ai-model": model },
  });
}
