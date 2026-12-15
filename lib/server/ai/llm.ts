import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { z } from "zod";
import type { Provider } from "@/lib/server/env";
import { TASKS, type TaskName, type TaskOutput } from "@/lib/tasks";
import { parseAnthropic, streamAnthropic } from "./anthropic";
import { mockTask, streamMock } from "./mock";
import { parseOpenAI, streamOpenAI } from "./openai";
import type { ChatInput, StreamEvent } from "./types";

/** Provider-agnostic streaming chat. Yields text + reasoning deltas. */
export function streamChat(provider: Provider, input: ChatInput): AsyncGenerator<StreamEvent> {
  if (provider === "anthropic") return streamAnthropic(input);
  if (provider === "openai") return streamOpenAI(input);
  return streamMock(input.messages, input.signal);
}

/** Collect a full (non-streaming) text answer. Handy inside agent steps. */
export async function completeText(provider: Provider, input: ChatInput): Promise<string> {
  let text = "";
  for await (const ev of streamChat(provider, input)) if (ev.type === "text") text += ev.delta;
  return text;
}

/** Provider-agnostic structured generation for a registered task (see lib/tasks.ts). */
export async function runTask<T extends TaskName>(
  provider: Provider,
  task: T,
  input: string,
  extraInstructions?: string,
): Promise<TaskOutput<T>> {
  const def = TASKS[task];
  const system = extraInstructions ? `${def.system}\n\n${extraInstructions}` : def.system;
  if (provider === "mock") return mockTask(task, input);
  if (provider === "anthropic") {
    return parseAnthropic({ schema: def.schema as z.ZodType, system, prompt: input }) as Promise<TaskOutput<T>>;
  }
  return parseOpenAI({ schema: def.schema as z.ZodType, name: task, system, prompt: input }) as Promise<TaskOutput<T>>;
}

/** Turn SDK errors into a short message that is safe to show in the UI. */
export function friendlyError(err: unknown): { message: string; status: number } {
  if (err instanceof Anthropic.AuthenticationError) return { message: "Invalid ANTHROPIC_API_KEY (401).", status: 401 };
  if (err instanceof OpenAI.AuthenticationError) return { message: "Invalid OPENAI_API_KEY (401).", status: 401 };
  if (err instanceof Anthropic.RateLimitError || err instanceof OpenAI.RateLimitError)
    return { message: "Rate limited by the AI provider. Wait a moment or switch provider.", status: 429 };
  if (err instanceof Anthropic.NotFoundError)
    return { message: `Model not found. Check ANTHROPIC_MODEL. (${err.message})`, status: 404 };
  if (err instanceof OpenAI.NotFoundError)
    return { message: `Model not found. Check OPENAI_MODEL. (${err.message})`, status: 404 };
  if (err instanceof Anthropic.APIError)
    return { message: `Anthropic API error ${err.status ?? ""}: ${err.message}`, status: 502 };
  if (err instanceof OpenAI.APIError)
    return { message: `OpenAI API error ${err.status ?? ""}: ${err.message}`, status: 502 };
  if (err instanceof Error && err.name === "AbortError") return { message: "Request aborted.", status: 499 };
  if (err instanceof Error) return { message: err.message, status: 500 };
  return { message: String(err), status: 500 };
}
