#!/usr/bin/env node
/**
 * Put one of your scenarios on Deepslate's own platform, wired back to this app:
 *
 *   ./run.sh dev                                                    terminal 1
 *   ./run.sh tunnel                                                 terminal 2, prints an https link
 *   ./run.sh deepslate:assistant https://xyz.trycloudflare.com insurance     terminal 3
 *
 * Then call the assistant in the Deepslate dashboard. Its tools run here, and the finished call shows up
 * on your Calls page. Run it again after the tunnel link changes: it updates the same assistant.
 * Add --dry-run to print what would be sent.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { deepslate, env, loadScenarios, missingKeys } from "./lib/deepslate-api.mjs";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const dryRun = process.argv.includes("--dry-run");
const publicUrl = args.find((a) => a.startsWith("https://"))?.replace(/\/$/, "");
const scenarioId = args.find((a) => !a.startsWith("http")); // default: the first scenario
const fail = (msg) => {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
};

if (!publicUrl) fail("Give me your tunnel link: ./run.sh deepslate:assistant https://xyz.trycloudflare.com insurance");
if (missingKeys.length && !dryRun) fail(`Missing in .env.local: ${missingKeys.join(", ")}`);

const { scenarios } = await loadScenarios().catch((err) => fail(`Start ./run.sh dev first (${err.message})`));
const s = scenarioId ? scenarios.find((x) => x.id === scenarioId) : scenarios[0];
if (!s) fail(`No scenario "${scenarioId}". Choose one of: ${scenarios.map((x) => x.id).join(", ")}`);

let token = env("WEBHOOK_TOKEN");
if (!token) {
  token = dryRun ? "example-token" : randomBytes(18).toString("base64url");
  if (!dryRun) {
    appendFileSync(
      ".env.local",
      `\n# Added by ./run.sh deepslate:assistant. Only Deepslate may call your webhooks.\nWEBHOOK_TOKEN=${token}\n`,
    );
    console.log("\nAdded WEBHOOK_TOKEN to .env.local. Restart ./run.sh dev before you call the assistant.");
  }
}
const authorization = `Bearer ${token}`;

const payload = {
  name: `Hackathon: ${s.title}`,
  systemPrompt: s.prompt,
  systemPromptGreeting: s.greeting,
  llmAudioContentGenerationStrategyId: "",
  extensions: s.toolDefinitions.map(({ name, description, parameters }) => ({
    type: "tool_webhook",
    parameters: {
      name,
      serverUrl: `${publicUrl}/api/deepslate/tools`,
      schema: JSON.stringify({ name, description, parameters }),
      method: "POST",
      headers: { Authorization: authorization },
    },
  })),
  callEventHooks: [
    {
      type: "call_concluded",
      parameters: {
        url: `${publicUrl}/api/deepslate/events`,
        method: "POST",
        headers: [{ name: "Authorization", value: authorization }],
      },
    },
  ],
};

if (dryRun) {
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

try {
  const org = `/api/v2/vendors/${env("DEEPSLATE_VENDOR_ID")}/organizations/${env("DEEPSLATE_ORGANIZATION_ID")}`;
  const voices = (await deepslate("GET", `${org}/llm-generation-strategies?size=50`)).data ?? [];
  if (!voices.length)
    fail("Your account has no voice model yet. Create any bot once in the Deepslate dashboard, then run this again.");
  payload.llmAudioContentGenerationStrategyId = env("DEEPSLATE_STRATEGY_ID") ?? voices[0].id;

  const existing = ((await deepslate("GET", "/assistants?size=100")).data ?? []).find((a) => a.name === payload.name);
  if (existing) {
    // PUT replaces everything, so keep a phone number that was connected in the dashboard.
    const { data } = await deepslate("GET", `/assistants/${existing.id}`);
    if (data?.telephoneNumberId) payload.telephoneNumberId = data.telephoneNumberId;
    await deepslate("PUT", `/assistants/${existing.id}`, payload);
  } else await deepslate("POST", "/assistants", payload);
  console.log(
    `\n✓ ${existing ? "Updated" : "Created"} "${payload.name}" (voice model: ${voices[0].name ?? voices[0].id})`,
  );
  console.log("  Open https://app.deepslate.eu, find it under your inbound bots, and call it there.\n");
} catch (err) {
  fail(err.message);
}
