/**
 * Offline stand-in for the Deepslate Realtime API. It speaks the real wire protocol
 * (protobuf, via Deepslate's own generated bindings), so the bridge runs exactly the same
 * code path with and without an API key. The conversation itself is scripted:
 *   you talk -> fixed transcript -> size_pv_system tool call -> answer using the tool result.
 */
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { ClientBoundMessageSchema, ServiceBoundMessageSchema } from "@deepslate-labs/proto";
import { WebSocketServer } from "ws";

const SPEECH_RMS = 0.015;
const END_OF_TURN_MS = 600;
const MAX_TURN_MS = 5000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const USER_LINES = [
  "Hallo, wir haben ein Haus in Potsdam mit etwa 45 Quadratmetern Süddach und verbrauchen 4.500 Kilowattstunden im Jahr. Was würden Sie empfehlen?",
  "Das klingt gut. Können Sie mich morgen zurückrufen?",
];

function rms(bytes) {
  const n = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (view.getInt16(i * 2, true) / 0x8000) ** 2;
  return n ? Math.sqrt(sum / n) : 0;
}

/** Quiet tone: proves the audio path when a voice is configured. Real speech needs the real API. */
function tone(sampleRate, ms) {
  const n = Math.round((sampleRate * ms) / 1000);
  const out = new DataView(new ArrayBuffer(n * 2));
  for (let i = 0; i < n; i++) out.setInt16(i * 2, Math.sin((i / sampleRate) * 2 * Math.PI * 220) * 1500, true);
  return new Uint8Array(out.buffer);
}

export function startDeepslateMock() {
  return new Promise((resolve, reject) => {
    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    wss.on("error", reject);
    wss.on("listening", () => resolve({ url: `ws://127.0.0.1:${wss.address().port}`, close: () => wss.close() }));

    wss.on("connection", (ws) => {
      const send = (payload) =>
        ws.readyState === ws.OPEN &&
        ws.send(toBinary(ClientBoundMessageSchema, create(ClientBoundMessageSchema, { payload })));
      let sampleRate = 16000;
      let hasTts = false;
      let toolNames = [];
      let turnId = 0;
      let userTurns = 0;
      let busy = false;
      let speechStart = 0;
      let lastSpeech = 0;
      const toolWaiters = new Map();

      async function say(text) {
        const id = turnId++;
        send({ case: "responseBegin", value: { turnId: id } });
        for (const word of text.match(/\S+\s*/g) ?? []) {
          send({ case: "modelTextFragment", value: { text: word, turnId: id } });
          await sleep(25);
        }
        if (hasTts) send({ case: "modelAudioChunk", value: { audio: { data: tone(sampleRate, 400) }, turnId: id } });
        send({ case: "inferenceComplete", value: { turnId: id } });
        send({ case: "responseEnd", value: { turnId: id } });
      }

      async function userTurn() {
        busy = true;
        const n = userTurns++;
        send({
          case: "userTranscriptionResult",
          value: { turnId: turnId++, text: USER_LINES[Math.min(n, USER_LINES.length - 1)], language: "de" },
        });
        if (n === 0 && toolNames.includes("size_pv_system")) {
          const id = `mock-call-${n}`;
          const result = new Promise((r) => toolWaiters.set(id, r));
          send({
            case: "toolCallRequest",
            value: {
              id,
              name: "size_pv_system",
              parameters: {
                annual_consumption_kwh: 4500,
                roof_area_m2: 45,
                orientation: "south",
                battery: true,
                heat_pump: false,
                ev_charger: false,
              },
            },
          });
          const raw = await Promise.race([result, sleep(10_000)]);
          let s = null;
          try {
            s = JSON.parse(raw);
          } catch {
            /* fall through to the generic answer */
          }
          await say(
            s?.kwp
              ? `Für Ihr Dach passen ${String(s.kwp).replace(".", ",")} Kilowatt Peak mit ${s.panels} Modulen und ${String(s.batteryKwh).replace(".", ",")} Kilowattstunden Speicher. Darf ich einen Termin vorschlagen?`
              : "Das rechne ich gerne für Sie aus. Wann passt Ihnen ein Termin?",
          );
        } else {
          await say("Sehr gerne. Ich habe den Rückruf für morgen um zehn Uhr notiert.");
        }
        busy = false;
        speechStart = 0;
      }

      ws.on("message", (data) => {
        const { payload } = fromBinary(ServiceBoundMessageSchema, new Uint8Array(data));
        if (payload.case === "initializeSessionRequest") {
          sampleRate = payload.value.outputAudioLine?.sampleRate ?? sampleRate;
          hasTts = Boolean(payload.value.ttsConfiguration);
          send({ case: "sessionReady", value: {} });
        } else if (payload.case === "updateToolDefinitionsRequest") {
          toolNames = payload.value.toolDefinitions.map((t) => t.name);
        } else if (payload.case === "toolCallResponse") {
          toolWaiters.get(payload.value.id)?.(payload.value.result);
        } else if (payload.case === "triggerInference") {
          void say("Guten Tag, hier ist der Solar-Assistent. Wie kann ich helfen?");
        } else if (payload.case === "userInput" && payload.value.input.case === "textData") {
          if (!busy) void userTurn();
        } else if (payload.case === "userInput" && payload.value.input.case === "audioData" && !busy) {
          const now = Date.now();
          if (rms(payload.value.input.value.data) > SPEECH_RMS) {
            if (!speechStart) {
              speechStart = now;
              send({ case: "playbackClearBuffer", value: {} });
            }
            lastSpeech = now;
          }
          if (speechStart && (now - lastSpeech > END_OF_TURN_MS || now - speechStart > MAX_TURN_MS)) void userTurn();
        }
      });
    });
  });
}
