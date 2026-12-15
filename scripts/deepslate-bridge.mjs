#!/usr/bin/env node
/**
 * Browser <-> Deepslate speech-to-speech bridge.
 *
 *   ./run.sh dev          # terminal 1 (also serves the tools at /api/tools)
 *   ./run.sh deepslate    # terminal 2 -> ws://localhost:8788
 *   Voice page -> Realtime tab -> protocol "Deepslate bridge" -> Connect
 *
 * Why a bridge: Deepslate's WebSocket is server-side only (Bearer header + protobuf frames),
 * and their docs list WebRTC as under construction. Keys stay here, never in the browser.
 *
 * Browser side (simple on purpose):
 *   up    first message: JSON { type: "session.start", sampleRate, systemPrompt?, greet? }
 *         then binary PCM16 mono frames, or JSON { type: "text", text }
 *   down  binary PCM16 (only if a voice is configured), and JSON { type: ... }:
 *         ready | user_transcript | assistant_text | response_begin | response_end |
 *         interrupt | tool_call | tool_result | error
 *
 * With no DEEPSLATE_* keys it talks to scripts/lib/deepslate-mock.mjs instead.
 */
import { DeepslateSession, elevenLabsConfigFromEnv, HostedTtsMode } from "@deepslate-labs/core";
import { WebSocketServer } from "ws";
import { startDeepslateMock } from "./lib/deepslate-mock.mjs";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local: run on the mock */
}

const env = (k) => process.env[k]?.trim() || undefined;
const PORT = Number(env("BRIDGE_PORT") ?? 8788);
const APP_URL = (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
const EXTRA_ORIGINS = (env("BRIDGE_ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const log = (...a) => console.log("[deepslate]", ...a);

const SYSTEM_PROMPT =
  env("DEEPSLATE_SYSTEM_PROMPT") ??
  "You are a friendly phone agent for a solar and heat-pump installer. Always reply in the caller's language. " +
    "Keep replies to one or two short spoken sentences, with no lists or markdown. Ask one question at a time. " +
    "Use size_pv_system for any solar numbers and never guess them. Save the lead with create_crm_lead once you " +
    "know the caller's name or city and what they want.";

const REQUIRED = ["DEEPSLATE_API_KEY", "DEEPSLATE_VENDOR_ID", "DEEPSLATE_ORGANIZATION_ID"];
const missing = REQUIRED.filter((k) => !env(k));
const forceMock = env("AI_PROVIDER")?.toLowerCase() === "mock"; // the offline switch for the whole app
const live = missing.length === 0 && !forceMock;

function ttsConfig() {
  const voiceId = env("DEEPSLATE_VOICE_ID");
  if (voiceId) return { provider: "hosted", voiceId, mode: HostedTtsMode.LOW_LATENCY };
  if (env("ELEVENLABS_API_KEY") && env("ELEVENLABS_VOICE_ID")) return elevenLabsConfigFromEnv();
  return undefined; // text only: the Voice page then reads replies with the browser voice
}

async function loadTools() {
  try {
    const res = await fetch(`${APP_URL}/api/tools`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()).tools;
  } catch (err) {
    log(`no tools: ${APP_URL}/api/tools is not reachable (${err.message}). Start ./run.sh dev first.`);
    return [];
  }
}

async function callTool(name, input) {
  const res = await fetch(`${APP_URL}/api/tools`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, input }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json();
  return res.ok ? body.result : { error: body.error ?? `HTTP ${res.status}` };
}

// Local only, and only pages served from localhost may connect: otherwise any website you
// have open could start a session on your Deepslate credit.
function originAllowed(origin) {
  if (!origin) return true; // not a browser
  if (EXTRA_ORIGINS.includes(origin)) return true;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

const mock = live ? null : await startDeepslateMock();
const wss = new WebSocketServer({ port: PORT, host: "127.0.0.1", verifyClient: ({ origin }) => originAllowed(origin) });

wss.on("error", (err) => {
  console.error(
    err.code === "EADDRINUSE" ? `[deepslate] port ${PORT} is in use. Try BRIDGE_PORT=8789 ./run.sh deepslate` : err,
  );
  process.exit(1);
});

wss.on("listening", () => {
  log(`bridge on ws://localhost:${PORT} · tools from ${APP_URL}/api/tools`);
  if (live)
    log(
      `LIVE · model ${env("DEEPSLATE_MODEL") ?? "platform default"} · voice ${ttsConfig()?.provider ?? "none (text only)"}`,
    );
  else
    log(
      `MOCK (scripted conversation) · ${forceMock ? "AI_PROVIDER=mock" : `set ${missing.join(", ")}`} in .env.local${forceMock ? "" : " to go live"}`,
    );
});

wss.on("connection", (browser) => {
  const emit = (msg) => browser.readyState === browser.OPEN && browser.send(JSON.stringify(msg));
  let session = null;
  let sampleRate = 16000;

  async function start(config) {
    sampleRate = Number(config.sampleRate) || 16000;
    const tools = await loadTools();
    if (browser.readyState !== browser.OPEN) return; // closed while we were loading

    session = DeepslateSession.create(
      {
        vendorId: env("DEEPSLATE_VENDOR_ID") ?? "mock",
        organizationId: env("DEEPSLATE_ORGANIZATION_ID") ?? "mock",
        apiKey: env("DEEPSLATE_API_KEY") ?? "mock",
        systemPrompt: config.systemPrompt || SYSTEM_PROMPT,
        ...(mock ? { wsUrl: mock.url } : { model: env("DEEPSLATE_MODEL") }),
      },
      { ttsConfig: ttsConfig() },
    );

    session.on("sessionInitialized", () => emit({ type: "ready", mode: live ? "live" : "mock", tools: tools.length }));
    session.on("userTranscription", (text, language) => emit({ type: "user_transcript", text, language }));
    session.on("textFragment", (text) => emit({ type: "assistant_text", text }));
    session.on("responseBegin", () => emit({ type: "response_begin" }));
    session.on("responseEnd", () => emit({ type: "response_end" }));
    session.on("playbackBufferClear", () => emit({ type: "interrupt" }));
    session.on("audioChunk", (pcm) => browser.readyState === browser.OPEN && browser.send(pcm, { binary: true }));
    session.on("toolCall", async (callId, name, params) => {
      emit({ type: "tool_call", name, input: params });
      const t0 = Date.now();
      // Every tool call needs a response, or the model waits forever.
      const result = await callTool(name, params).catch((err) => ({ error: err.message }));
      emit({ type: "tool_result", name, ms: Date.now() - t0, result });
      await session?.sendToolResponse(callId, result);
    });
    session.on("error", (category, message, traceId) =>
      emit({ type: "error", message: `${category}: ${message}`, traceId }),
    );
    session.on("fatalError", (err) => {
      log("session ended:", err.message);
      emit({ type: "error", message: err.message });
      browser.close(1011, "upstream failed");
    });

    await session.updateTools(
      tools.map((t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
    );
    session.start();
    if (config.greet) await session.triggerInference("Greet the caller briefly and ask how you can help.");
  }

  browser.on("message", (data, isBinary) => {
    if (isBinary) {
      if (session) void session.sendAudio(new Uint8Array(data), sampleRate, 1);
      return;
    }
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return emit({ type: "error", message: "Expected JSON text or binary PCM16" });
    }
    if (msg.type === "session.start" && !session) {
      start(msg).catch((err) => emit({ type: "error", message: err.message }));
    } else if (msg.type === "text" && msg.text) {
      void session?.sendText(String(msg.text));
    }
  });

  browser.on("close", () => {
    void session?.close();
    session = null;
  });
});

process.on("SIGINT", () => process.exit(0));
