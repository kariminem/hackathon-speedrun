import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "@/lib/server/env";
import type { ChatInput, StreamEvent } from "./types";

/**
 * Claude via the official Anthropic SDK.
 *
 * - Default model: claude-opus-5-5 (override with ANTHROPIC_MODEL).
 * - Thinking is always on for Opus 5.5 (adaptive); depth is controlled with
 *   `output_config.effort` (ANTHROPIC_EFFORT, default "low" for snappy demos).
 * - Server-side refusal fallbacks are enabled (ANTHROPIC_FALLBACKS=off to disable):
 *   if the model declines, the API re-runs the request on a fallback model inside
 *   the same call. If the beta is ever rejected (400), we retry once without it.
 */

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;
export function getAnthropic(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: env().anthropicKey });
  return client;
}

function fallbackParams(on: boolean) {
  return on ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {};
}

export async function* streamAnthropic(input: ChatInput): AsyncGenerator<StreamEvent> {
  const cfg = env();
  const useFallbacks = cfg.anthropicFallbacks !== "off";
  let emitted = false;

  async function* run(withFallbacks: boolean): AsyncGenerator<StreamEvent> {
    const stream = getAnthropic().beta.messages.stream(
      {
        model: cfg.anthropicModel,
        max_tokens: 64000,
        ...(input.system ? { system: input.system } : {}),
        messages: input.messages,
        // "summarized" streams a readable summary of the reasoning, so the UI can
        // show "thinking..." instead of a silent pause before the answer.
        thinking: { type: "adaptive", display: "summarized" },
        output_config: { effort: cfg.anthropicEffort },
        ...fallbackParams(withFallbacks),
      },
      { signal: input.signal },
    );

    for await (const event of stream) {
      if (event.type !== "content_block_delta") continue;
      if (event.delta.type === "text_delta") {
        emitted = true;
        yield { type: "text", delta: event.delta.text };
      } else if (event.delta.type === "thinking_delta" && event.delta.thinking) {
        emitted = true;
        yield { type: "reasoning", delta: event.delta.thinking };
      }
    }

    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      yield { type: "text", delta: "\n\n_Claude declined to answer this request._" };
    } else if (final.stop_reason === "max_tokens") {
      yield { type: "text", delta: "\n\n_[response truncated: max_tokens reached]_" };
    }
  }

  try {
    yield* run(useFallbacks);
  } catch (err) {
    if (useFallbacks && !emitted && err instanceof Anthropic.BadRequestError) {
      console.warn("[anthropic] request rejected with fallbacks on; retrying without:", err.message);
      yield* run(false);
      return;
    }
    throw err;
  }
}

/** Structured output: Claude returns JSON validated against the Zod schema. */
export async function parseAnthropic<T extends z.ZodType>(opts: {
  schema: T;
  system: string;
  prompt: string;
}): Promise<z.infer<T>> {
  const cfg = env();
  const useFallbacks = cfg.anthropicFallbacks !== "off";

  const call = async (withFallbacks: boolean) => {
    const res = await getAnthropic().beta.messages.parse({
      model: cfg.anthropicModel,
      max_tokens: 16000,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      output_config: { format: betaZodOutputFormat(opts.schema), effort: cfg.anthropicEffort },
      ...fallbackParams(withFallbacks),
    });
    if (res.stop_reason === "refusal") throw new Error("Claude declined this request.");
    if (res.parsed_output == null) {
      throw new Error(`Claude did not return valid JSON (stop_reason: ${res.stop_reason}).`);
    }
    return res.parsed_output as z.infer<T>;
  };

  try {
    return await call(useFallbacks);
  } catch (err) {
    if (useFallbacks && err instanceof Anthropic.BadRequestError) {
      console.warn("[anthropic] parse rejected with fallbacks on; retrying without:", err.message);
      return call(false);
    }
    throw err;
  }
}
