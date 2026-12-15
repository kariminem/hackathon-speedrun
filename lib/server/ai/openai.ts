import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { env } from "@/lib/server/env";
import type { ChatInput, StreamEvent } from "./types";

/**
 * OpenAI via the official SDK. Uses Chat Completions so OPENAI_BASE_URL can point
 * at any OpenAI-compatible server too (Groq, Mistral, Together, local Ollama, ...).
 * Speech-to-text and text-to-speech also live here.
 */

let client: OpenAI | null = null;
export function getOpenAI(): OpenAI {
  if (!client) {
    const e = env();
    client = new OpenAI({ apiKey: e.openaiKey, baseURL: e.openaiBaseUrl });
  }
  return client;
}

export async function* streamOpenAI(input: ChatInput): AsyncGenerator<StreamEvent> {
  const stream = await getOpenAI().chat.completions.create(
    {
      model: env().openaiModel,
      stream: true,
      messages: [...(input.system ? [{ role: "system" as const, content: input.system }] : []), ...input.messages],
    },
    { signal: input.signal },
  );
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content;
    if (delta) yield { type: "text", delta };
  }
}

export async function parseOpenAI<T extends z.ZodType>(opts: {
  schema: T;
  name: string;
  system: string;
  prompt: string;
}): Promise<z.infer<T>> {
  const completion = await getOpenAI().chat.completions.parse({
    model: env().openaiModel,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.prompt },
    ],
    response_format: zodResponseFormat(opts.schema, opts.name),
  });
  const msg = completion.choices[0]?.message;
  if (msg?.refusal) throw new Error(`OpenAI refused: ${msg.refusal}`);
  if (msg?.parsed == null) throw new Error("OpenAI did not return valid JSON.");
  return msg.parsed as z.infer<T>;
}

/** Speech-to-text. Falls back to an older model if the configured one is unavailable. */
export async function transcribeOpenAI(file: File, language?: string): Promise<{ text: string; model: string }> {
  const primary = env().openaiTranscribeModel;
  const attempt = async (model: string) => {
    const res = await getOpenAI().audio.transcriptions.create({
      file,
      model,
      ...(language ? { language } : {}),
    });
    return { text: res.text, model };
  };
  try {
    return await attempt(primary);
  } catch (err) {
    const fallback = "gpt-4o-mini-transcribe";
    if (primary !== fallback && (err instanceof OpenAI.NotFoundError || err instanceof OpenAI.BadRequestError)) {
      console.warn(`[openai] transcribe with ${primary} failed (${err.message}); retrying with ${fallback}`);
      return attempt(fallback);
    }
    throw err;
  }
}

/** Text-to-speech. Returns the upstream Response so the body can be streamed to the browser. */
export async function speakOpenAI(text: string, voice?: string): Promise<Response> {
  const e = env();
  return getOpenAI().audio.speech.create({
    model: e.openaiTtsModel,
    voice: voice || e.openaiTtsVoice,
    input: text,
    response_format: "mp3",
  });
}
