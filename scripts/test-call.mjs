#!/usr/bin/env node
/**
 * Real spoken calls to the running app, without a human: Deepslate's own voices play the caller.
 *   ./run.sh dev                         terminal 1
 *   ./run.sh call:test refund german     terminal 2. Costs a few cents of Deepslate credit per call
 * Prints what was heard, said and done, the final form and card, and the time to the first sound.
 * Add your own call to CALLS at the bottom.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { DeepslateSession, HostedTtsMode } from "@deepslate-labs/core";
import { hostedVoices, live } from "./lib/deepslate-api.mjs";
const DIR = ".data/test-voices";
mkdirSync(DIR, { recursive: true });
const RATE = 24000,
  FRAME = 960;
if (!live) {
  console.error("This needs real Deepslate keys in .env.local and AI_PROVIDER=auto.");
  process.exit(1);
}
const voices = await hostedVoices();
const VOICE = {
  en: voices.find((v) => v.locale?.startsWith("en"))?.realtimeVoiceId,
  de: voices.filter((v) => v.locale?.startsWith("de")).at(-1)?.realtimeVoiceId, // not the one Nora uses
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function speak(text, lang) {
  const f = `${DIR}/${createHash("md5")
    .update(lang + text)
    .digest("hex")
    .slice(0, 10)}.pcm`;
  if (existsSync(f)) return readFileSync(f);
  const chunks = [];
  let last = 0;
  const s = DeepslateSession.create(
    {
      vendorId: process.env.DEEPSLATE_VENDOR_ID,
      organizationId: process.env.DEEPSLATE_ORGANIZATION_ID,
      apiKey: process.env.DEEPSLATE_API_KEY,
      systemPrompt: "Say nothing.",
      maxRetries: 0,
    },
    { ttsConfig: { provider: "hosted", voiceId: VOICE[lang], mode: HostedTtsMode.LOW_LATENCY } },
  );
  s.on("audioChunk", (p) => {
    chunks.push(Buffer.from(p));
    last = Date.now();
  });
  s.on("error", (c, m) => console.log("tts error", c, m));
  s.start();
  await s.sendDirectSpeech(text, true, true);
  const t0 = Date.now();
  while (Date.now() - t0 < 25000 && (!last || Date.now() - last < 1500)) await sleep(100);
  await s.close();
  let pcm = Buffer.concat(chunks),
    end = pcm.length - 2;
  while (end > 0 && Math.abs(pcm.readInt16LE(end)) < 250) end -= 2;
  pcm = pcm.subarray(0, end + 2);
  writeFileSync(f, pcm);
  return pcm;
}
async function call(scenario, lines, lang) {
  const clips = [];
  for (const l of lines) clips.push(await speak(l, lang));
  const ws = new WebSocket(process.env.BRIDGE ?? "ws://localhost:8788");
  ws.binaryType = "arraybuffer";
  let playEnd = 0,
    speaking = false,
    firstAudioAt = 0,
    saidEnd = 0,
    audio = 0,
    buf = "",
    summary = null,
    responding = false,
    lastEvent = Date.now(),
    open = 0;
  const queue = [],
    form = {};
  let trip = null;
  ws.onmessage = ({ data }) => {
    lastEvent = Date.now();
    if (typeof data !== "string") {
      audio += data.byteLength;
      if (saidEnd && !firstAudioAt) firstAudioAt = Date.now();
      playEnd = Math.max(playEnd, Date.now()) + (data.byteLength / 2 / RATE) * 1000;
      return;
    }
    const m = JSON.parse(data);
    if (m.type === "user_transcript") console.log(`  heard: ${m.text} (${m.language})`);
    else if (m.type === "assistant_text") buf += m.text;
    else if (m.type === "response_begin") responding = true;
    else if (m.type === "response_end") {
      responding = false;
      if (buf.trim()) console.log(`  NORA: ${buf.trim()}`);
      buf = "";
    } else if (m.type === "interrupt") playEnd = Date.now();
    else if (m.type === "tool_call") {
      open++;
      console.log(`    -> ${m.name} ${JSON.stringify(m.input)}`);
    } else if (m.type === "tool_result") {
      open--;
      if (m.trip) trip = m.trip;
      console.log(`    <- ${JSON.stringify(m.result).slice(0, 260)}`);
    } else if (m.type === "details") Object.assign(form, m.values);
    else if (m.type === "query_result") summary = m.text;
    else if (m.type === "error") console.log("  ERROR", m.message);
  };
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = () => j(new Error("no bridge"));
  });
  ws.send(JSON.stringify({ type: "session.start", scenario }));
  let next = Date.now(),
    clip = null,
    pos = 0;
  const mic = setInterval(() => {
    while (next <= Date.now()) {
      next += 20;
      if (!clip && queue.length) {
        clip = queue.shift();
        pos = 0;
        speaking = true;
        saidEnd = 0;
        firstAudioAt = 0;
      }
      const f = Buffer.alloc(FRAME);
      if (clip) {
        clip.copy(f, 0, pos, pos + FRAME);
        pos += FRAME;
        if (pos >= clip.length) {
          clip = null;
          speaking = false;
          saidEnd = Date.now();
        }
      }
      if (ws.readyState === 1) ws.send(f);
    }
  }, 10);
  const quiet = async (max = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < max) {
      await sleep(50);
      if (!responding && !open && audio && Date.now() > playEnd + 600 && Date.now() - lastEvent > 1300) return;
    }
    console.log("  [waited too long]");
  };
  const t0 = Date.now(),
    ms = [];
  await quiet();
  for (const [i, l] of lines.entries()) {
    console.log(`  CALLER: ${l}`);
    queue.push(clips[i]);
    while (queue.length || speaking) await sleep(20);
    while (!firstAudioAt && Date.now() - saidEnd < 12000) await sleep(20);
    ms.push(firstAudioAt ? firstAudioAt - saidEnd : null);
    await quiet();
  }
  const seconds = Math.round((Date.now() - t0) / 1000);
  ws.send(
    JSON.stringify({
      type: "query",
      id: "summary",
      prompt: "You write short notes about finished phone calls. Answer at once, without explaining your thinking.",
      instructions: "Summarise this call in two short sentences in English.",
    }),
  );
  for (let t = 0; summary === null && t < 200; t++) await sleep(50);
  console.log(
    `  SUMMARY ${summary?.trim()}\n  FORM ${JSON.stringify(form)}\n  CARD ${JSON.stringify(trip?.solution)} ${JSON.stringify(trip?.human ?? "")}\n  first sound after (ms): ${ms.join(", ")} · ${seconds}s`,
  );
  clearInterval(mic);
  ws.close();
  await sleep(300);
}
const CALLS = {
  flight: [
    "spreeair",
    "en",
    [
      "Hi, my flight to London was cancelled and nobody here can help me! My name is Emma Carter.",
      "K, L, four, two, X, R.",
      "The afternoon one is better for me.",
      "No, that's all. Thanks.",
    ],
  ],
  train: [
    "spreeair",
    "en",
    [
      "Hello, this is Daniel Fischer. The reference is F, W, five, eight, Z, T. We are two people and we need to get to Munich.",
      "Is there really no flight at all?",
      "Okay, then we take the train.",
      "Can you repeat the code please?",
    ],
  ],
  human: [
    "spreeair",
    "en",
    [
      "My daughter is eleven and she is alone at the airport! Her name is Mia Hoffmann, H, A, six, three, T, U.",
      "Can you not just put her on the next flight?",
      "Okay. When will they call me?",
    ],
  ],
  german: [
    "spreeair-de",
    "de",
    [
      "Guten Tag, hier ist Katharina Maier. Mein Flug nach Wien ist ausgefallen.",
      "G, R, sieben, eins, Q, D.",
      "Gibt es auch einen Flug ab Berlin?",
      "Ja, den nehme ich bitte.",
      "Bekomme ich eigentlich eine Entschädigung?",
    ],
  ],
  refund: [
    "spreeair",
    "en",
    [
      "Hi, Emma Carter, reference K, L, four, two, X, R. Just give me the first flight tomorrow morning.",
      "Yes, book it.",
      "And I want my money back for the hotel tonight.",
      "Yes please.",
    ],
  ],
  spell: [
    "spreeair",
    "en",
    [
      "Hello, this is Daniel Fischer. The reference is F, W, five, eight, Z, T. We are two people and we need to get to Munich.",
      "Okay, then we take the train.",
    ],
  ],
  wild: [
    "spreeair",
    "en",
    [
      "Hello, Daniel Fischer here, reference F, W, five, eight, Z, T. Can we take a train to Munich?",
      "So what can you do for us?",
      "Yes, please do that.",
    ],
  ],
  names: [
    "spreeair",
    "en",
    [
      "Hi, this is Sofia Klein. I don't have my booking reference with me.",
      "Oh wait, I found it. W, K, three, five, R, Z.",
      "Yes, the train is fine.",
    ],
  ],
};
const ids = process.argv.slice(2);
if (!ids.length || ids.some((id) => !CALLS[id])) {
  console.log(`Choose one or more: ${Object.keys(CALLS).join(" ")}`);
  process.exit(1);
}
for (const id of ids) {
  const [scenario, lang, lines] = CALLS[id];
  console.log(`\n=== ${id}`);
  await call(scenario, lines, lang);
}
process.exit(0);
