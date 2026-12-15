/**
 * Practice server: an offline stand-in for Deepslate. It speaks the real protocol (protobuf, through
 * Deepslate's own generated bindings), so the bridge runs the same code with and without a key.
 * The conversation is the `script` of the scenario: whatever you say, the next line is played.
 */
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { ClientBoundMessageSchema, ServiceBoundMessageSchema } from "@deepslate-labs/proto";
import { WebSocketServer } from "ws";

const SPEECH_RMS = 0.015;
const END_OF_TURN_MS = 700;
const MAX_TURN_MS = 6000;
const THINK_MS = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SCRIPT_OVER = {
  en: "That was the end of the practice script. Add your Deepslate key to talk freely.",
  de: "Das war das Ende des Übungsgesprächs. Mit Ihrem Deepslate-Schlüssel können Sie frei sprechen.",
};

function rms(bytes) {
  const n = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (view.getInt16(i * 2, true) / 0x8000) ** 2;
  return n ? Math.sqrt(sum / n) : 0;
}

/** Replace {{tool.key}} with the real result of that tool. */
function fill(value, results) {
  if (Array.isArray(value)) return value.map((v) => fill(v, results));
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, results)]));
  if (typeof value !== "string") return value;
  return value.replace(/\{\{(\w+)\.(\w+)\}\}/g, (_, tool, key) => String(results[tool]?.[key] ?? "…"));
}

/** The format that SUMMARY_INSTRUCTIONS in lib/scenarios.ts asks for. */
const asLines = (s) =>
  [
    `SUMMARY: ${s.summary}`,
    `TOPIC: ${s.topic}`,
    `MOOD: ${s.mood}`,
    `SOLVED: ${s.resolved ? "yes" : "no"}`,
    ...(s.next_steps.length ? s.next_steps : ["none"]).map((t) => `NEXT: ${t}`),
  ].join("\n");

export function startDeepslateMock() {
  return new Promise((resolve, reject) => {
    let scenario = null;
    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    wss.on("error", reject);
    wss.on("listening", () =>
      resolve({
        url: `ws://127.0.0.1:${wss.address().port}`,
        /** Used by the next connection. */
        useScript: (s) => (scenario = s),
        close: () => wss.close(),
      }),
    );

    wss.on("connection", (ws) => {
      const s = scenario;
      const results = {};
      const toolWaiters = new Map();
      let turnId = 0;
      let line = 0;
      let busy = false;
      let speechStart = 0;
      let lastSpeech = 0;

      const send = (payload) =>
        ws.readyState === ws.OPEN &&
        ws.send(toBinary(ClientBoundMessageSchema, create(ClientBoundMessageSchema, { payload })));

      async function say(text) {
        const id = turnId++;
        send({ case: "responseBegin", value: { turnId: id } });
        for (const word of text.match(/\S+\s*/g) ?? []) {
          send({ case: "modelTextFragment", value: { text: word, turnId: id } });
          await sleep(25);
        }
        send({ case: "inferenceComplete", value: { turnId: id } });
        send({ case: "responseEnd", value: { turnId: id } });
      }

      async function runTool({ name, input }, n) {
        const id = `practice-${line}-${n}`;
        const answer = new Promise((r) => toolWaiters.set(id, r));
        send({ case: "toolCallRequest", value: { id, name, parameters: fill(input, results) } });
        const raw = await Promise.race([answer, sleep(10_000)]);
        try {
          results[name] = JSON.parse(raw);
        } catch {
          results[name] = {};
        }
        await sleep(250); // slow enough to watch the form fill in
      }

      async function nextLine(typed) {
        busy = true;
        const step = s?.script[line];
        // Typed text is already on screen, so only speech gets a transcript (as with the real API).
        if (!typed && step)
          send({
            case: "userTranscriptionResult",
            value: { turnId: turnId++, text: step.user, language: s.language },
          });
        await sleep(THINK_MS);
        for (const [n, t] of (step?.tools ?? []).entries()) await runTool(t, n);
        await say(step ? fill(step.reply, results) : SCRIPT_OVER[s?.language ?? "en"]);
        line++;
        busy = false;
        speechStart = 0;
      }

      ws.on("message", (data) => {
        const { payload } = fromBinary(ServiceBoundMessageSchema, new Uint8Array(data));
        if (payload.case === "initializeSessionRequest") {
          send({ case: "sessionReady", value: {} });
        } else if (payload.case === "toolCallResponse") {
          toolWaiters.get(payload.value.id)?.(payload.value.result);
        } else if (payload.case === "conversationQuery") {
          const done = line > 0;
          const empty = {
            summary: "The caller hung up before saying anything.",
            topic: "No conversation",
            mood: "neutral",
            resolved: false,
            next_steps: [],
          };
          send({
            case: "conversationQueryResult",
            value: { text: asLines(done && s ? s.sampleSummary : empty) },
          });
        } else if (payload.case === "userInput" && payload.value.input.case === "textData") {
          if (!busy) void nextLine(true);
        } else if (payload.case === "userInput" && payload.value.input.case === "audioData" && !busy) {
          const now = Date.now();
          if (rms(payload.value.input.value.data) > SPEECH_RMS) {
            if (!speechStart) {
              speechStart = now;
              send({ case: "playbackClearBuffer", value: {} });
            }
            lastSpeech = now;
          }
          if (speechStart && (now - lastSpeech > END_OF_TURN_MS || now - speechStart > MAX_TURN_MS))
            void nextLine(false);
        }
      });
    });
  });
}
