#!/usr/bin/env node
/**
 * Smoke-test every route against a running server.
 *   npm run smoke                       # against http://localhost:3000, mock provider
 *   npm run smoke -- --live             # ALSO hit the real configured providers (uses your API keys)
 *   BASE_URL=https://xyz.trycloudflare.com npm run smoke
 * Exit code 1 if anything fails.
 */

const args = process.argv.slice(2);
const LIVE = args.includes("--live");
const BASE = (process.env.BASE_URL || args.find((a) => a.startsWith("http")) || "http://localhost:3000").replace(
  /\/$/,
  "",
);

const results = [];
const c = {
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
};

async function test(name, fn) {
  const t0 = Date.now();
  try {
    const note = await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ${c.green("✓")} ${name} ${c.dim(`${Date.now() - t0}ms${note ? ` · ${note}` : ""}`)}`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - t0, err });
    console.log(`  ${c.red("✗")} ${name} ${c.dim(`${Date.now() - t0}ms`)}\n      ${c.red(err?.message ?? err)}`);
  }
}
function skip(name, why) {
  console.log(`  ${c.yellow("-")} ${name} ${c.dim(`skipped: ${why}`)}`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function json(path, init) {
  const res = await fetch(BASE + path, init);
  const body = await res.json().catch(() => null);
  return { res, body };
}
const post = (path, body) =>
  fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** Parse an AI SDK UI message stream (SSE) into chunks. */
async function readSse(res) {
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)));
}

/** 1 second 440 Hz tone as a 16 kHz mono WAV. */
function makeWav() {
  const rate = 16000;
  const n = rate;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
  return buf;
}

async function chatCheck(provider) {
  const res = await post("/api/chat", {
    provider,
    messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "Say hello in five words." }] }],
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  const chunks = await readSse(res);
  const err = chunks.find((ch) => ch.type === "error");
  assert(!err, `stream error: ${err?.errorText}`);
  const text = chunks
    .filter((ch) => ch.type === "text-delta")
    .map((ch) => ch.delta)
    .join("");
  assert(text.length > 0, "no text-delta chunks received");
  assert(
    chunks.some((ch) => ch.type === "finish"),
    "no finish chunk",
  );
  return `${chunks.length} chunks, "${text.slice(0, 40).replace(/\s+/g, " ")}…"`;
}

async function agentCheck(provider) {
  const res = await post("/api/agent", {
    provider,
    goal: "A homeowner in Berlin uses 4500 kWh per year with a 40 m2 south roof and wants a battery. Size it and log the lead.",
  });
  assert(res.ok, `HTTP ${res.status}`);
  const events = (await res.text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  const err = events.find((e) => e.type === "error");
  assert(!err, `agent error: ${err?.message}`);
  const done = events.filter((e) => e.type === "step" && e.step.status === "done");
  assert(done.length >= 1, "no completed tool steps");
  const final = events.find((e) => e.type === "final");
  assert(final?.text, "no final answer");
  return `${done.length} tool steps: ${[...new Set(done.map((e) => e.step.tool))].join(", ")}`;
}

async function main() {
  console.log(`\nSmoke testing ${BASE}${LIVE ? " (LIVE providers)" : ""}\n`);

  let health;
  await test("GET /api/tools lists tools as JSON Schema", async () => {
    const { res, body } = await json("/api/tools");
    assert(res.status === 200, `status ${res.status}`);
    const pv = body.tools.find((t) => t.name === "size_pv_system");
    assert(pv?.parameters?.type === "object" && pv.description, "size_pv_system schema missing");
  });
  await test("POST /api/tools runs a tool", async () => {
    const input = {
      annual_consumption_kwh: 4500,
      roof_area_m2: 45,
      orientation: "south",
      battery: true,
      heat_pump: false,
      ev_charger: false,
    };
    const res = await post("/api/tools", { name: "size_pv_system", input });
    const body = await res.json();
    assert(res.status === 200 && body.result.kwp > 0, `status ${res.status}`);
  });
  await test("POST /api/tools rejects bad input + unknown tools", async () => {
    const bad = await post("/api/tools", { name: "size_pv_system", input: { orientation: "up" } });
    const unknown = await post("/api/tools", { name: "nope", input: {} });
    assert(bad.status === 400 && unknown.status === 404, `${bad.status}/${unknown.status}`);
  });
  await test("GET /api/health", async () => {
    const { res, body } = await json("/api/health");
    assert(res.ok && body?.ok, `HTTP ${res.status}`);
    health = body;
    return `default=${body.defaultProvider} (${body.defaultModel}), node ${body.node}`;
  });
  if (!health) {
    console.log(c.red("\nServer not reachable. Start it with `npm run dev` (or use `npm run verify`).\n"));
    process.exit(1);
  }

  console.log(c.dim("\n  pages"));
  for (const path of ["/", "/chat", "/voice", "/agent"]) {
    await test(`GET ${path}`, async () => {
      const res = await fetch(BASE + path);
      const html = await res.text();
      assert(res.ok, `HTTP ${res.status}`);
      assert(html.includes("Speedrun"), "page did not render the app shell");
    });
  }

  console.log(c.dim("\n  /api/mock-data"));
  await test("dashboard bundle", async () => {
    const { res, body } = await json("/api/mock-data?type=dashboard");
    assert(res.ok, `HTTP ${res.status}`);
    for (const k of ["kpis", "energy", "hourly", "leads", "pipeline", "calls", "activity"])
      assert(Array.isArray(body[k]), `missing ${k}`);
    assert(body.energy.length === 12 && body.hourly.length === 24, "unexpected series length");
    return `${body.kpis.length} KPIs, ${body.leads.length} leads`;
  });
  await test("leads?count=5 is deterministic", async () => {
    const a = (await json("/api/mock-data?type=leads&count=5&seed=7")).body;
    const b = (await json("/api/mock-data?type=leads&count=5&seed=7")).body;
    assert(a.length === 5, `expected 5 rows, got ${a.length}`);
    assert(a[0].name === b[0].name && a[4].valueEur === b[4].valueEur, "same seed returned different data");
  });
  await test("knowledge-base search", async () => {
    const { body } = await json("/api/mock-data?type=search&q=battery%20sizing");
    assert(body.length > 0 && body[0].title.toLowerCase().includes("battery"), "expected a battery doc first");
    return body[0].title;
  });
  await test("PV sizing calculator", async () => {
    const { body } = await json("/api/mock-data?type=sizing&kwh=4500&m2=45&orientation=south&battery=1");
    assert(body.kwp > 3 && body.kwp < 12 && body.batteryKwh > 0 && body.paybackYears > 0, "implausible sizing");
    return `${body.kwp} kWp, ${body.batteryKwh} kWh battery, payback ${body.paybackYears}y`;
  });
  await test("unknown type -> 400", async () => {
    const { res } = await json("/api/mock-data?type=nope");
    assert(res.status === 400, `expected 400, got ${res.status}`);
  });

  console.log(c.dim("\n  /api/chat"));
  await test("UI message stream (mock)", () => chatCheck("mock"));
  await test("reasoning parts are streamed (mock)", async () => {
    const res = await post("/api/chat", { provider: "mock", messages: [{ role: "user", content: "hi" }] });
    const chunks = await readSse(res);
    assert(
      chunks.some((ch) => ch.type === "reasoning-delta"),
      "no reasoning-delta",
    );
    const start = chunks.find((ch) => ch.type === "start");
    assert(start?.messageMetadata?.provider === "mock", "missing provider metadata");
  });
  await test("plain text stream, curl-style body (mock)", async () => {
    const res = await post("/api/chat", {
      provider: "mock",
      format: "text",
      messages: [{ role: "user", content: "solar for 4500 kWh?" }],
    });
    const text = await res.text();
    assert(res.ok && text.includes("kWp"), "unexpected text response");
    return `${text.length} chars`;
  });
  await test("bad body -> 400", async () => {
    const res = await post("/api/chat", { nope: true });
    assert(res.status === 400, `expected 400, got ${res.status}`);
  });
  if (!health.providers.anthropic.configured) {
    await test("missing ANTHROPIC_API_KEY -> clear 400", async () => {
      const res = await post("/api/chat", { provider: "anthropic", messages: [{ role: "user", content: "hi" }] });
      const body = await res.json();
      assert(
        res.status === 400 && body.error.includes("ANTHROPIC_API_KEY"),
        `got ${res.status} ${JSON.stringify(body)}`,
      );
    });
  }

  console.log(c.dim("\n  /api/generate"));
  await test("GET lists tasks", async () => {
    const { body } = await json("/api/generate");
    assert(
      body.tasks.some((t) => t.name === "solar_lead"),
      "solar_lead missing",
    );
    return body.tasks.map((t) => t.name).join(", ");
  });
  await test("solar_lead extraction (mock)", async () => {
    const { res, body } = await json("/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        task: "solar_lead",
        provider: "mock",
        input: "Hallo, hier ist Anna Weber aus Potsdam. 45 m² Süddach, 4.500 kWh im Jahr, Solaranlage mit Speicher.",
      }),
    });
    assert(res.ok, `HTTP ${res.status}: ${JSON.stringify(body)}`);
    assert(
      body.data.city === "Potsdam" && body.data.annual_consumption_kwh === 4500,
      `unexpected: ${JSON.stringify(body.data)}`,
    );
    return `${body.data.customer_name}, ${body.data.city}, ${body.data.annual_consumption_kwh} kWh`;
  });
  for (const task of ["call_summary", "proposal", "agent_plan", "extract"]) {
    await test(`${task} (mock)`, async () => {
      const res = await post("/api/generate", {
        task,
        provider: "mock",
        input: "Customer in Hamburg wants a heat pump appointment.",
      });
      const body = await res.json();
      assert(res.ok && body.data, `HTTP ${res.status}: ${JSON.stringify(body)}`);
    });
  }
  await test("invalid task -> 400", async () => {
    const res = await post("/api/generate", { task: "nope", input: "x" });
    assert(res.status === 400, `expected 400, got ${res.status}`);
  });

  console.log(c.dim("\n  /api/audio-transcribe, /api/tts"));
  await test("transcribe WAV upload (mock)", async () => {
    const form = new FormData();
    form.append("file", new Blob([makeWav()], { type: "audio/wav" }), "tone.wav");
    form.append("provider", "mock");
    const { res, body } = await json("/api/audio-transcribe", { method: "POST", body: form });
    assert(res.ok && body.text, `HTTP ${res.status}: ${JSON.stringify(body)}`);
    return `${body.bytes} bytes -> "${body.text.slice(0, 30)}…"`;
  });
  await test("missing file -> 400", async () => {
    const { res } = await json("/api/audio-transcribe", { method: "POST", body: new FormData() });
    assert(res.status === 400, `expected 400, got ${res.status}`);
  });
  if (health.providers.openai.configured) {
    if (LIVE) {
      await test("TTS returns audio (OpenAI)", async () => {
        const res = await post("/api/tts", { text: "Hello from the hackathon." });
        assert(res.ok && res.headers.get("content-type")?.includes("audio"), `HTTP ${res.status}`);
        return `${(await res.arrayBuffer()).byteLength} bytes`;
      });
    } else skip("TTS (OpenAI)", "pass --live to call the real API");
  } else {
    await test("TTS without OpenAI key -> 501 (browser fallback)", async () => {
      const res = await post("/api/tts", { text: "hello" });
      assert(res.status === 501, `expected 501, got ${res.status}`);
    });
  }

  console.log(c.dim("\n  /api/agent"));
  await test("tool-calling agent (mock)", () => agentCheck("mock"));

  if (LIVE) {
    console.log(c.dim("\n  live providers"));
    for (const p of ["anthropic", "openai"]) {
      if (!health.providers[p].configured) {
        skip(`${p}`, "no API key configured");
        continue;
      }
      await test(`chat via ${p}`, () => chatCheck(p));
      await test(`structured output via ${p}`, async () => {
        const res = await post("/api/generate", {
          task: "solar_lead",
          provider: p,
          input: "I'm Tom from Leipzig, we use 5200 kWh a year and want solar + battery.",
        });
        const body = await res.json();
        assert(res.ok, `HTTP ${res.status}: ${body.error}`);
        return `${body.data.city}, ${body.data.annual_consumption_kwh} kWh, ${body.ms}ms`;
      });
      await test(`tool agent via ${p}`, () => agentCheck(p));
    }
    if (health.providers.openai.configured) {
      await test("transcribe via OpenAI", async () => {
        const form = new FormData();
        form.append("file", new Blob([makeWav()], { type: "audio/wav" }), "tone.wav");
        form.append("provider", "openai");
        const { res, body } = await json("/api/audio-transcribe", { method: "POST", body: form });
        assert(res.ok, `HTTP ${res.status}: ${body?.error}`);
        return `model ${body.model}, text: "${body.text}"`;
      });
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${failed.length ? c.red(`${failed.length} failed`) : c.green("all passed")} · ${results.length - failed.length}/${results.length} checks\n`,
  );
  return failed.length === 0;
}

export { main as runSmoke };

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("smoke.mjs")) {
  main().then((ok) => process.exit(ok ? 0 : 1));
}
