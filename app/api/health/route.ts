import { available, env, modelFor, resolveProvider } from "@/lib/server/env";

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
  return Response.json({
    ok: true,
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
      tts: avail.openai ? "openai" : "browser speechSynthesis",
      mcp: !!process.env.MCP_SERVER_URL,
    },
    node: process.version,
    time: new Date().toISOString(),
  });
}
