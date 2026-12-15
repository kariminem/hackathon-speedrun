import { z } from "zod";
import { available, env } from "@/lib/server/env";
import { friendlyError } from "@/lib/server/ai/llm";
import { speakOpenAI } from "@/lib/server/ai/openai";

export const maxDuration = 60;

const Body = z.object({ text: z.string().min(1).max(4000), voice: z.string().optional() });

/**
 * POST /api/tts { text, voice? } -> audio/mpeg stream (OpenAI TTS).
 * Without OPENAI_API_KEY it returns 501 and the client falls back to the
 * browser's built-in speechSynthesis (see hooks/use-speak.ts).
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { text: string }" }, { status: 400 });
  if (!available().openai || env().aiProvider === "mock") {
    return Response.json({ error: "OPENAI_API_KEY not set - use browser speechSynthesis." }, { status: 501 });
  }
  try {
    const upstream = await speakOpenAI(parsed.data.text, parsed.data.voice);
    return new Response(upstream.body, {
      headers: { "content-type": "audio/mpeg", "cache-control": "no-store" },
    });
  } catch (err) {
    console.error("[api/tts]", err);
    const { message, status } = friendlyError(err);
    return Response.json({ error: message }, { status });
  }
}
