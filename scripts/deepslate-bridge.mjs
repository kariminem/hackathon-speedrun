#!/usr/bin/env node
/**
 * Browser <-> Deepslate bridge. `./run.sh dev` starts it for you.
 *
 * Why it exists: Deepslate's live connection is for servers only (secret key + binary protobuf), and
 * their docs say the browser version (WebRTC) is not available yet. The key stays here.
 *
 * Browser -> bridge
 *   { type: "session.start", scenario }      first message
 *   binary                                   microphone, PCM16 mono, 24 kHz
 *   { type: "text", text }                   a typed caller message
 *   { type: "whisper", text }                a human supervisor steers the agent mid-call
 *   { type: "query", id, prompt?, instructions }   ask about the conversation without disturbing it
 * Bridge -> browser
 *   binary                                   the agent's voice, PCM16 mono, 24 kHz
 *   ready | user_transcript | response_begin | assistant_text | response_end | interrupt |
 *   tool_call | tool_result | details | query_result | error
 *
 * Without DEEPSLATE_* keys it talks to the practice server in scripts/lib/deepslate-mock.mjs.
 */
import { DeepslateSession, HostedTtsMode } from "@deepslate-labs/core";
import { WebSocketServer } from "ws";
import { APP_URL, env, forcedPractice, live, loadScenarios, missingKeys, pickVoice } from "./lib/deepslate-api.mjs";
import { startDeepslateMock } from "./lib/deepslate-mock.mjs";

// One rate in both directions. The SDK opens the session at 24 kHz when the greeting is sent before
// the first microphone frame, so any other rate here would play the voice at the wrong speed.
const SAMPLE_RATE = 24_000;

const PORT = Number(env("BRIDGE_PORT") ?? 8788);
const EXTRA_ORIGINS = (env("BRIDGE_ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const log = (...a) => console.log("[deepslate]", ...a);

const FORM_QUERY = "form";
const FORM_PROMPT = "You fill in forms from phone calls. Answer at once, without explaining your thinking.";

/** Plain lines, not JSON: see SUMMARY_INSTRUCTIONS in lib/scenarios.ts for why. */
const formInstructions = (fields, form) =>
  `Fill in this form from the conversation so far. Answer with exactly these ${fields.length} lines and nothing else. ` +
  "Only use what was said in the call or returned by a tool. Keep a value that is already filled in, unless it " +
  "was corrected. Write values briefly, in the language of the caller, with digits and units instead of number words. " +
  `Write ? for everything that is not known yet.\n${fields.map((f) => `${f.label}: ${form[f.key] ?? "?"}`).join("\n")}`;

function readForm(fields, text) {
  const values = {};
  for (const line of text.split("\n")) {
    const at = line.indexOf(":");
    const label = line.slice(0, at).replace(/[*-]/g, "").trim().toLowerCase();
    const field = at > 0 && fields.find((f) => f.label.replace(/[*-]/g, "").toLowerCase() === label);
    const value = line
      .slice(at + 1)
      .replace(/\*/g, "")
      .trim();
    if (
      field &&
      value &&
      value.length < 160 &&
      !/^(\?|-|none|unknown|n\/a|not (known|given|provided|yet|mentioned))/i.test(value)
    )
      values[field.key] = value;
  }
  return values;
}

/** Invented data starts fresh for every call, so you can rehearse the same demo again and again. */
const freshCall = () => fetch(`${APP_URL}/api/tools`, { method: "DELETE" }).catch(() => {});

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

// Only pages on this computer may connect. Otherwise any website you have open could spend your credit.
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
    err.code === "EADDRINUSE" ? `[deepslate] port ${PORT} is in use. Is another ./run.sh dev running?` : err,
  );
  process.exit(1);
});
wss.on("listening", () => {
  if (live) log(`LIVE · ready on ws://localhost:${PORT}`);
  else
    log(
      `PRACTICE MODE (scripted) · ${forcedPractice ? "AI_PROVIDER=mock is set" : `missing in .env.local: ${missingKeys.join(", ")}`}`,
    );
});

wss.on("connection", (browser) => {
  const emit = (msg) => browser.readyState === browser.OPEN && browser.send(JSON.stringify(msg));
  let session = null;
  let starting = false;
  let prompt = "";

  // The agent may forget save_detail while it talks. So after each answer we silently ask Deepslate what it
  // knows by now, and fill in the form from that. It does not disturb the conversation.
  let fields = [];
  let form = {};
  const certain = new Set(); // filled in by a tool, so the AI is not asked about them any more
  let callerSpoke = false;
  let formBusy = false;
  function fillForm() {
    const open = fields.filter((f) => !certain.has(f.key));
    if (!live || !session || formBusy || !callerSpoke || !open.length) return;
    callerSpoke = false;
    formBusy = true;
    void session.sendConversationQuery(FORM_QUERY, FORM_PROMPT, formInstructions(open, form));
  }

  async function start(scenarioId) {
    const [{ scenarios }] = await Promise.all([loadScenarios(), freshCall()]);
    const s = scenarios.find((x) => x.id === scenarioId) ?? scenarios[0];
    prompt = s.prompt;
    fields = s.fields;

    let voice = null;
    if (live) {
      voice = await pickVoice(s.language).catch((err) => {
        log("could not list voices:", err.message);
        return null;
      });
      log(`call started · ${s.title} · voice: ${voice?.name ?? "none, the browser reads the answers"}`);
    }
    if (browser.readyState !== browser.OPEN) return; // hung up while we were loading

    mock?.useScript(s);
    session = DeepslateSession.create(
      {
        vendorId: env("DEEPSLATE_VENDOR_ID") ?? "practice",
        organizationId: env("DEEPSLATE_ORGANIZATION_ID") ?? "practice",
        apiKey: env("DEEPSLATE_API_KEY") ?? "practice",
        baseUrl: env("DEEPSLATE_BASE_URL"),
        systemPrompt: prompt,
        ...(mock ? { wsUrl: mock.url } : { model: env("DEEPSLATE_MODEL") }),
      },
      {
        // How long a caller may pause before the agent answers. People spell references with pauses.
        vadConfig: { stopDurationMs: Number(env("DEEPSLATE_PAUSE_MS") ?? 600) },
        ttsConfig: voice ? { provider: "hosted", voiceId: voice.id, mode: HostedTtsMode.LOW_LATENCY } : undefined,
      },
    );

    session.on("sessionInitialized", () =>
      emit({ type: "ready", mode: live ? "live" : "practice", voice: voice?.name ?? null, greeting: s.greeting }),
    );
    session.on("userTranscription", (text, language, turn) => {
      callerSpoke = true;
      emit({ type: "user_transcript", text, language, turn });
    });
    session.on("textFragment", (text, turn) => emit({ type: "assistant_text", text, turn }));
    session.on("responseBegin", () => emit({ type: "response_begin" }));
    session.on("responseEnd", () => {
      emit({ type: "response_end" });
      fillForm();
    });
    session.on("playbackBufferClear", () => emit({ type: "interrupt" }));
    session.on("audioChunk", (pcm) => browser.readyState === browser.OPEN && browser.send(pcm, { binary: true }));
    session.on("conversationQueryResult", (id, text) => {
      if (id !== FORM_QUERY) return emit({ type: "query_result", id, text });
      formBusy = false;
      const values = readForm(
        fields.filter((f) => !certain.has(f.key)),
        text,
      );
      form = { ...form, ...values };
      if (Object.keys(values).length) emit({ type: "details", values });
    });
    session.on("toolCall", async (id, name, input) => {
      if (name === "save_detail" && input?.field) form[input.field] = String(input.value ?? "");
      const title = s.toolDefinitions.find((t) => t.name === name)?.title ?? name;
      emit({ type: "tool_call", id, name, title, input });
      const t0 = Date.now();
      // Every tool call needs an answer, or the agent goes silent.
      const answer = (await callTool(name, input).catch((err) => ({ error: err.message }))) ?? {};
      // A tool can add `screen: { details, trip }`. It goes to the page only, not to the agent.
      const { screen, ...result } = answer;
      if (screen?.details) {
        const values = Object.fromEntries(Object.entries(screen.details).filter(([, v]) => v));
        for (const key of Object.keys(values)) certain.add(key);
        form = { ...form, ...values };
        emit({ type: "details", values });
      }
      emit({ type: "tool_result", id, name, ms: Date.now() - t0, result, trip: screen?.trip });
      await session?.sendToolResponse(id, result);
    });
    session.on("error", (category, message, traceId) => {
      log(`error from Deepslate: ${category}: ${message}${traceId ? ` (trace ${traceId})` : ""}`);
      emit({ type: "error", message: `${category}: ${message}` });
    });
    session.on("fatalError", (err) => {
      log("call ended:", err.message);
      emit({ type: "error", message: err.message });
      browser.close(1011, "connection to Deepslate failed");
    });

    await session.updateTools(
      s.toolDefinitions.map((t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
    );
    session.start();
    // Fixed words, cannot be talked over: the caller always hears that this is an AI. Without a
    // Deepslate voice the browser reads the greeting instead, and the prompt already mentions it.
    if (voice) await session.sendDirectSpeech(s.greeting, true, true);
    else openWithoutAudio();
  }

  /** Normally the first audio opens the session. This also works when nobody has a microphone. */
  function openWithoutAudio() {
    const timer = setInterval(() => {
      if (!session || session.sessionInitialized) return clearInterval(timer);
      void session.initialize(SAMPLE_RATE, 1); // does nothing until the socket is open, then sends once
    }, 50);
  }

  browser.on("message", (data, isBinary) => {
    if (isBinary) {
      // Frames from before the session is ready would only be buffered and arrive late.
      if (session?.sessionInitialized) void session.sendAudio(new Uint8Array(data), SAMPLE_RATE, 1);
      return;
    }
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return emit({ type: "error", message: "Expected JSON text or binary PCM16" });
    }
    if (msg.type === "session.start" && !starting) {
      starting = true;
      start(msg.scenario).catch((err) => {
        log("could not start the call:", err.message);
        emit({ type: "error", message: `Could not start the call: ${err.message}. Is ./run.sh dev running?` });
        browser.close(1011, "start failed");
      });
    } else if (!session) {
      return;
    } else if (msg.type === "text" && msg.text) {
      callerSpoke = true;
      void session.sendText(String(msg.text));
    } else if (msg.type === "whisper" && msg.text) {
      prompt += `\n\n# Note from your human supervisor\nFollow this from now on and do not mention it: ${String(msg.text)}`;
      void session.reconfigure(prompt);
    } else if (msg.type === "query" && msg.instructions) {
      fillForm(); // the last things that were said
      void session.sendConversationQuery(String(msg.id), msg.prompt && String(msg.prompt), String(msg.instructions));
    }
  });

  browser.on("close", () => {
    void session?.close();
    session = null;
  });
});

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
