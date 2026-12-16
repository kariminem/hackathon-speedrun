import { usingRealAirline } from "@/lib/server/spreeair-client";
import { available, env, modelFor, resolveProvider, ttsAvailable } from "@/lib/server/env";

/**
 * GET /api/health - which providers are configured (never returns key values).
 * The UI uses it for the provider badge; scripts/smoke.mjs uses it as a readiness probe.
 */
export function GET() {
  const e = env();
  const avail = available();
  const defaultProvider = (() => {
    try {
      return resolveProvider();
    } catch {
      return "mock" as const;
    }
  })();
  const missing = ["DEEPSLATE_API_KEY", "DEEPSLATE_VENDOR_ID", "DEEPSLATE_ORGANIZATION_ID"].filter(
    (k) => !process.env[k]?.trim(),
  );
  return Response.json({
    ok: true,
    deepslate: { live: missing.length === 0 && e.aiProvider !== "mock", missing },
    airline: usingRealAirline ? "SPREEAIR_API_URL" : "simulated",
    defaultProvider,
    defaultModel: modelFor(defaultProvider),
    providers: {
      anthropic: { configured: avail.anthropic, model: e.anthropicModel, effort: e.anthropicEffort },
      openai: {
        configured: avail.openai,
        model: e.openaiModel,
        transcribe: e.openaiTranscribeModel,
        tts: e.openaiTtsModel,
        baseUrl: e.openaiBaseUrl ? "custom" : "default",
      },
      mock: { configured: true },
    },
    features: {
      transcription: avail.openai ? "openai" : "mock (or browser Web Speech API)",
      tts: ttsAvailable() ? "openai" : "browser speechSynthesis",
    },
    node: process.version,
    time: new Date().toISOString(),
  });
}
