/**
 * Server-only environment + provider resolution.
 * Never import this from a "use client" file - it reads secrets.
 */

export type Provider = "anthropic" | "openai" | "mock";
export const PROVIDERS: Provider[] = ["anthropic", "openai", "mock"];

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

/** Read at call time so edits to .env.local are picked up after a dev-server restart. */
export function env() {
  return {
    aiProvider: (clean(process.env.AI_PROVIDER) ?? "auto").toLowerCase(),

    anthropicKey: clean(process.env.ANTHROPIC_API_KEY),
    anthropicModel: clean(process.env.ANTHROPIC_MODEL) ?? "claude-opus-5-5",
    // low | medium | high | xhigh | max - "low" keeps chat + voice snappy.
    anthropicEffort: (clean(process.env.ANTHROPIC_EFFORT) ?? "low") as "low" | "medium" | "high" | "xhigh" | "max",
    // "default" = server-side refusal fallbacks on; "off" disables them.
    anthropicFallbacks: clean(process.env.ANTHROPIC_FALLBACKS) ?? "default",

    openaiKey: clean(process.env.OPENAI_API_KEY),
    openaiBaseUrl: clean(process.env.OPENAI_BASE_URL),
    openaiModel: clean(process.env.OPENAI_MODEL) ?? "gpt-5.4-mini",
    openaiTranscribeModel: clean(process.env.OPENAI_TRANSCRIBE_MODEL) ?? "gpt-transcribe",
    openaiTtsModel: clean(process.env.OPENAI_TTS_MODEL) ?? "gpt-4o-mini-tts",
    openaiTtsVoice: clean(process.env.OPENAI_TTS_VOICE) ?? "alloy",
  };
}

export function available(): Record<Provider, boolean> {
  const e = env();
  return { anthropic: !!e.anthropicKey, openai: !!e.openaiKey, mock: true };
}

/** Server text-to-speech. OPENAI_TTS_MODEL=off for servers without it (Groq, Ollama): the browser voice is used. */
export function ttsAvailable(): boolean {
  const e = env();
  return !!e.openaiKey && e.openaiTtsModel.toLowerCase() !== "off" && e.aiProvider !== "mock";
}

export class ProviderError extends Error {
  status = 400;
}

/**
 * Pick the provider for a request.
 * - explicit "anthropic" | "openai" | "mock" in the request wins (errors if its key is missing)
 * - otherwise AI_PROVIDER from env, and "auto" = Anthropic > OpenAI > mock
 */
export function resolveProvider(requested?: unknown): Provider {
  const avail = available();
  const want =
    typeof requested === "string" && requested && requested !== "auto" ? requested.toLowerCase() : env().aiProvider;

  if (want === "auto") {
    if (avail.anthropic) return "anthropic";
    if (avail.openai) return "openai";
    return "mock";
  }
  if (!PROVIDERS.includes(want as Provider)) {
    throw new ProviderError(`Unknown provider "${want}". Use auto | anthropic | openai | mock.`);
  }
  if (!avail[want as Provider]) {
    const key = want === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY";
    throw new ProviderError(`${key} is not set. Add it to .env.local and restart the dev server.`);
  }
  return want as Provider;
}

export function modelFor(provider: Provider): string {
  const e = env();
  if (provider === "anthropic") return e.anthropicModel;
  if (provider === "openai") return e.openaiModel;
  return "mock";
}
