#!/usr/bin/env node
/**
 * ./run.sh deepslate:check : is my Deepslate account set up correctly?
 * Uses a few seconds of credit. Does not need the website to be running.
 */
import { DeepslateSession, HostedTtsMode } from "@deepslate-labs/core";
import { deepslate, env, forcedPractice, hostedVoices, missingKeys, pickVoice } from "./lib/deepslate-api.mjs";

const ok = (t) => console.log(`  \x1b[32m✓\x1b[0m ${t}`);
const bad = (t) => console.log(`  \x1b[31m✗\x1b[0m ${t}`);
const note = (t) => console.log(`  \x1b[33m-\x1b[0m ${t}`);
console.log("\nChecking your Deepslate account\n");

if (missingKeys.length) {
  bad(`Missing in .env.local: ${missingKeys.join(", ")}`);
  console.log("\n  Create a free account at https://app.deepslate.eu, then see step 3 in TOMORROW.md.\n");
  process.exit(1);
}
ok("All three values are set in .env.local");
if (forcedPractice)
  note("AI_PROVIDER=mock is set, so the app stays in practice mode. Use AI_PROVIDER=auto to go live.");

let failed = false;
let voice = null;
try {
  const { totalElements = 0 } = await deepslate("GET", "/sessions?size=1");
  ok(`The key works (${totalElements} calls in your history)`);
} catch (err) {
  failed = true;
  bad(`REST API: ${err.message}`);
}
try {
  const voices = await hostedVoices();
  for (const lang of ["en", "de"]) {
    const list = voices.filter((v) => v.locale?.toLowerCase().startsWith(lang)).slice(0, 5);
    if (list.length) ok(`Voices (${lang}): ${list.map((v) => `${v.name} = ${v.realtimeVoiceId}`).join(", ")}`);
  }
  voice = await pickVoice("en");
  if (voice) ok(`The app will use: ${voice.name}. To choose another, set DEEPSLATE_VOICE_ID.`);
  else note("No hosted voice found. The browser will read the answers aloud.");
} catch (err) {
  note(`Could not list voices: ${err.message}`);
}

const reply = await new Promise((resolve) => {
  const session = DeepslateSession.create(
    {
      vendorId: env("DEEPSLATE_VENDOR_ID"),
      organizationId: env("DEEPSLATE_ORGANIZATION_ID"),
      apiKey: env("DEEPSLATE_API_KEY"),
      baseUrl: env("DEEPSLATE_BASE_URL"),
      model: env("DEEPSLATE_MODEL"),
      systemPrompt: "You are testing a phone line. Answer in one short sentence.",
      maxRetries: 0,
    },
    { ttsConfig: voice ? { provider: "hosted", voiceId: voice.id, mode: HostedTtsMode.LOW_LATENCY } : undefined },
  );
  const out = { text: "", audioBytes: 0, firstMs: 0, error: "" };
  let t0 = 0;
  const finish = (error = "") => {
    clearTimeout(timer);
    void session.close();
    resolve({ ...out, error: error || out.error });
  };
  const timer = setTimeout(() => finish("No answer within 20 seconds"), 20_000);
  session.on("sessionInitialized", () => (t0 = Date.now()));
  session.on("textFragment", (t) => {
    out.firstMs ||= Date.now() - t0;
    out.text += t;
  });
  session.on("audioChunk", (pcm) => (out.audioBytes += pcm.byteLength));
  session.on("responseEnd", () => finish());
  session.on("error", (category, message) => (out.error = `${category}: ${message}`));
  session.on("fatalError", (err) => finish(err.message));
  session.start();
  void session.sendText("Please say hello and that the line works.");
});

if (reply.text) {
  ok(`It answered: "${reply.text.trim()}" (first words after ${reply.firstMs} ms)`);
  if (voice && !reply.audioBytes) note("It sent text but no sound. Try another DEEPSLATE_VOICE_ID.");
  else if (reply.audioBytes) ok(`It sent ${(reply.audioBytes / 48_000).toFixed(1)} seconds of speech`);
} else {
  failed = true;
  bad(`Live connection: ${reply.error || "no answer"}`);
}
console.log(
  failed
    ? "\nNot ready yet. Fix the red lines above.\n"
    : "\nReady. Start the app with ./run.sh dev and press Start call.\n",
);
process.exit(failed ? 1 : 0);
