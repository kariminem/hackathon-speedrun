import { available, env, ProviderError, resolveProvider } from "@/lib/server/env";
import { friendlyError } from "@/lib/server/ai/llm";
import { MOCK_TRANSCRIPT } from "@/lib/server/ai/mock";
import { transcribeOpenAI } from "@/lib/server/ai/openai";

export const maxDuration = 60;

const MAX_BYTES = 25 * 1024 * 1024; // OpenAI's upload limit

/**
 * POST /api/audio-transcribe - speech-to-text.
 * multipart/form-data:
 *   file      audio blob (webm / mp4 / m4a / ogg / wav / mp3)   required
 *   language  ISO 639-1 hint, e.g. "de" or "en"                optional
 *   provider  "auto" | "openai" | "mock"                        optional
 * Returns { text, provider, model, ms, bytes }.
 *
 * Claude has no speech-to-text endpoint, so "auto" uses OpenAI when its key is set
 * and otherwise returns a mock transcript (the browser Web Speech API in
 * hooks/use-speech-recognition.ts is the free, key-less alternative).
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Expected multipart/form-data with a `file` field." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: "Missing or empty `file` field." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "Audio file is larger than 25 MB." }, { status: 413 });
  }
  const language = (form.get("language") as string | null)?.slice(0, 2) || undefined;
  const requested = (form.get("provider") as string | null) ?? undefined;

  let provider: "openai" | "mock";
  try {
    if (requested === "mock") provider = "mock";
    else if (requested === "openai") provider = resolveProvider("openai") as "openai";
    else provider = available().openai && env().aiProvider !== "mock" ? "openai" : "mock"; // AI_PROVIDER=mock = fully offline
  } catch (err) {
    if (err instanceof ProviderError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }

  const started = Date.now();
  if (provider === "mock") {
    await new Promise((r) => setTimeout(r, 400));
    return Response.json({
      text: MOCK_TRANSCRIPT,
      provider,
      model: "mock",
      ms: Date.now() - started,
      bytes: file.size,
    });
  }

  try {
    const { text, model } = await transcribeOpenAI(file, language);
    return Response.json({ text, provider, model, ms: Date.now() - started, bytes: file.size });
  } catch (err) {
    console.error("[api/audio-transcribe]", err);
    const { message, status } = friendlyError(err);
    return Response.json({ error: message, provider, model: env().openaiTranscribeModel }, { status });
  }
}
