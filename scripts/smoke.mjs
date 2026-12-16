#!/usr/bin/env node
/**
 * Smoke-test every route against a running server.
 *   ./run.sh smoke                      # against ./run.sh dev, costs nothing
 *   ./run.sh smoke --live               # ALSO use your real keys (a few cents of credit)
 * Exit code 1 if anything fails.
 */

const args = process.argv.slice(2);
const LIVE = args.includes("--live");
const BASE = (process.env.BASE_URL || args.find((a) => a.startsWith("http")) || "http://localhost:3000").replace(
  /\/$/,
  "",
);

const BRIDGE = process.env.BRIDGE_URL || "ws://localhost:8788";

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

/** Play a whole scenario through the voice bridge, the way the Live call page does. */
function bridgeCall({ scenario, lines, audio = false }) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(BRIDGE);
    ws.binaryType = "arraybuffer";
    const out = { mode: "", heard: [], said: [], tools: {}, details: {}, summary: null, audioBytes: 0 };
    let line = 0;
    let mic = null;
    const timer = setTimeout(() => done(new Error(`timed out on line ${line + 1}`)), 60_000);
    const done = (err) => {
      clearTimeout(timer);
      clearInterval(mic);
      ws.close();
      if (err) reject(err);
      else resolve(out);
    };
    const next = () => {
      if (line >= lines) return ws.send(JSON.stringify({ type: "query", id: "s", instructions: "Summarise the call" }));
      line++;
      if (!audio) return ws.send(JSON.stringify({ type: "text", text: `test line ${line}` }));
      // Half a second of tone, then silence, in 20 ms frames at 24 kHz: like someone speaking briefly.
      let frame = 0;
      clearInterval(mic);
      mic = setInterval(() => {
        const pcm = new Int16Array(480);
        if (frame++ < 25) for (let i = 0; i < 480; i++) pcm[i] = Math.sin(i / 8) * 8000;
        ws.send(pcm.buffer);
      }, 20);
    };
    ws.onopen = () => ws.send(JSON.stringify({ type: "session.start", scenario }));
    ws.onerror = () => done(new Error(`no bridge on ${BRIDGE}. It starts with ./run.sh dev`));
    ws.onmessage = ({ data }) => {
      if (typeof data !== "string") return void (out.audioBytes += data.byteLength);
      const e = JSON.parse(data);
      if (e.type === "ready") {
        out.mode = e.mode;
        next();
      } else if (e.type === "user_transcript") out.heard.push(e.text);
      else if (e.type === "response_begin") out.said.push("");
      else if (e.type === "assistant_text") out.said[out.said.length - 1] += e.text;
      else if (e.type === "tool_call" && e.name === "save_detail") out.details[e.input.field] = e.input.value;
      else if (e.type === "details") Object.assign(out.details, e.values);
      else if (e.type === "tool_result") (out.tools[e.name] ??= []).push(e.result);
      else if (e.type === "response_end") next();
      else if (e.type === "query_result") {
        out.summary = e.text;
        done();
      } else if (e.type === "error") done(new Error(e.message));
    };
  });
}

async function main() {
  console.log(`\nSmoke testing ${BASE}${LIVE ? " (LIVE providers)" : ""}\n`);

  let health;
  await test("GET /api/health", async () => {
    const { res, body } = await json("/api/health");
    assert(res.ok && body?.ok, `HTTP ${res.status}`);
    health = body;
    return `Deepslate: ${body.deepslate.live ? "live" : "practice mode"}, text AI: ${body.defaultProvider}, node ${body.node}`;
  });
  if (!health) {
    console.log(c.red("\nServer not reachable. Start it with ./run.sh dev\n"));
    process.exit(1);
  }

  console.log(c.dim("\n  pages"));
  for (const path of ["/", "/calls", "/lab"]) {
    await test(`GET ${path}`, async () => {
      const res = await fetch(BASE + path);
      const html = await res.text();
      assert(res.ok, `HTTP ${res.status}`);
      assert(html.includes("Call Studio"), "page did not render the app shell");
    });
  }

  console.log(c.dim("\n  scenarios and tools"));
  let scenarios = [];
  await test("every scenario has a prompt, fields and known tools", async () => {
    const { res, body } = await json("/api/scenarios");
    assert(res.ok, `HTTP ${res.status}`);
    scenarios = body.scenarios;
    for (const s of scenarios) {
      assert(s.prompt.includes(s.greeting) && s.prompt.includes("# Role"), `${s.id}: prompt is incomplete`);
      const unknown = s.tools.filter((t) => !s.toolDefinitions.some((d) => d.name === t));
      assert(!unknown.length, `${s.id}: unknown tools ${unknown.join(", ")}`);
      const keys = new Set(s.fields.map((f) => f.key));
      const bad = s.script
        .flatMap((l) => l.tools ?? [])
        .filter((t) => t.name === "save_detail" && !keys.has(t.input.field));
      assert(!bad.length, `${s.id}: script saves an unknown field`);
    }
    return scenarios.map((s) => s.id).join(", ");
  });
  const run = async (name, input) => (await (await post("/api/tools", { name, input })).json()).result;
  // These check the example tools. Delete a tool from lib/server/tools.ts and its test is skipped.
  const toolNames = (await json("/api/tools")).body.tools.map((t) => t.name);
  const testTool = (tool, name, fn) =>
    toolNames.includes(tool) ? test(name, fn) : skip(name, `you removed the example tool ${tool}`);
  // The SpreeAir checks use the invented passengers, so they are skipped once the real airline is connected.
  const airTest = (name, fn) =>
    health.airline === "simulated"
      ? test(name, async () => {
          await fetch(`${BASE}/api/tools`, { method: "DELETE" });
          return fn();
        })
      : skip(name, "SPREEAIR_API_URL is set");
  const lookup = (booking_reference, passenger_name) => run("lookup_booking", { booking_reference, passenger_name });
  const air = (name, booking_reference, more) => run(name, { booking_reference, ...more });
  await airTest("SpreeAir: names by sound, misheard reference, wrong name", async () => {
    const exact = await lookup("KL42XR", "Emma Carter");
    const sound = await lookup("gr 71 qd", "Katarina Meyer");
    const misheard = await lookup("FV58CT", "Daniel Fischer");
    const twoPeople = await lookup(null, "Sofia Klein");
    const wrong = await lookup("KL42XR", "Peter Schulz");
    const nobody = await lookup("AAAAAA", "Peter Schulz");
    assert(exact.found && !exact.check && sound.passenger === "Katharina Maier", JSON.stringify({ exact, sound }));
    assert(misheard.reference === "FW58ZT" && misheard.check, JSON.stringify(misheard));
    assert(!twoPeople.found && !wrong.found && !nobody.found, JSON.stringify({ twoPeople, wrong, nobody }));
  });
  await airTest("SpreeAir: rebook a flight, seats count", async () => {
    const { first, flights } = await air("search_flights", "KL42XR");
    const made = await air("rebook_flight", "KL42XR", { flight_number: first });
    const invented = await air("rebook_flight", "KL42XR", { flight_number: "SPR 999" });
    assert(flights.length === 2 && made.done && !invented.done, JSON.stringify({ flights, made, invented }));
    assert(made.screen.trip.solution.kind === "flight", "the card does not show the flight");
    return `${made.flight_number}, ${made.departs}`;
  });
  await airTest("SpreeAir: flights full, train voucher instead", async () => {
    const full = await air("search_flights", "FW58ZT");
    const voucher = await air("issue_train_voucher", "FW58ZT");
    const again = await air("issue_train_voucher", "FW58ZT");
    const noTrain = await air("issue_train_voucher", "KL42XR");
    assert(!full.flights.length && voucher.done && !noTrain.done, JSON.stringify({ full, voucher, noTrain }));
    assert(again.voucher_code === voucher.voucher_code, "a second voucher was issued");
    return `${voucher.voucher_code}, ${voucher.worth_eur} euros`;
  });
  await airTest("SpreeAir: a child alone goes to a human", async () => {
    const child = await lookup("HA63TU", "Mia Hoffmann");
    const blocked = await air("rebook_flight", "HA63TU", { flight_number: "SPR 741" });
    const t = { passenger_name: null, reason: "Child alone", urgent: true, summary: "Test." };
    const ticket = await air("hand_off_to_human", "HA63TU", t);
    const byName = await air("hand_off_to_human", null, { ...t, passenger_name: "Mia Hofmann" });
    const unknown = await air("hand_off_to_human", null, t);
    assert(child.next.includes("hand_off_to_human") && !blocked.done, JSON.stringify({ child, blocked }));
    assert(byName.screen.trip.reference === "HA63TU", "the ticket is not linked to the booking");
    assert(ticket.done && unknown.done && ticket.screen.trip.human.summary, JSON.stringify(ticket));
    return `ticket ${ticket.ticket}, ${ticket.callback}`;
  });
  await testTool("lookup_customer", "customer lookup, found and not found", async () => {
    const hit = await run("lookup_customer", { customer_number: "4-7-1-1" });
    const miss = await run("lookup_customer", { customer_number: "9999" });
    assert(hit.found && hit.name === "Anna Weber" && !miss.found, JSON.stringify({ hit, miss }));
  });
  await testTool("submit_meter_reading", "meter reading: too low, too high, fine", async () => {
    const read = (reading_kwh) => run("submit_meter_reading", { customer_number: "1234", reading_kwh });
    const [low, high, fine] = [await read(19400), await read(514000), await read(51400)];
    assert(!low.accepted && !high.accepted && fine.accepted, JSON.stringify({ low, high, fine }));
    return `${fine.used_since_last_reading_kwh} kWh used`;
  });
  await testTool("book_appointment", "a booked time cannot be booked twice", async () => {
    const book = () => run("book_appointment", { name: "Test", service: "Test", day: "friday", time: "15:00" });
    const first = await book();
    const second = await book();
    assert(!second.booked, "the same time was booked twice");
    return first.booked ? "" : "already taken by an earlier run";
  });
  await testTool("search_knowledge", "knowledge search in English and German", async () => {
    const en = await run("search_knowledge", { query: "burst pipe floor" });
    const de = await run("search_knowledge", { query: "Zählerstand ablesen" });
    assert(
      en.results[0]?.title.startsWith("Water") && de.results[0]?.title.includes("meter"),
      JSON.stringify({ en, de }),
    );
  });
  await test("bad tool input -> 400, unknown tool -> 404", async () => {
    const bad = await post("/api/tools", { name: "save_detail", input: { field: 1 } });
    const unknown = await post("/api/tools", { name: "nope", input: {} });
    assert(bad.status === 400 && unknown.status === 404, `${bad.status}/${unknown.status}`);
  });

  console.log(c.dim("\n  full calls through the voice bridge"));
  if (health.deepslate.live) skip("practice calls", "you are live. Use ./run.sh deepslate:check to test your account");
  else {
    for (const s of scenarios) {
      await test(`practice call: ${s.id}`, async () => {
        const call = await bridgeCall({ scenario: s.id, lines: s.script.length });
        assert(call.mode === "practice", `expected practice mode, got ${call.mode}`);
        assert(call.said.length === s.script.length, `${call.said.length} of ${s.script.length} answers`);
        const failed = Object.entries(call.tools).filter(([, r]) => r.some((x) => x.error));
        assert(!failed.length, `tool failed: ${JSON.stringify(failed)}`);
        assert(/^SUMMARY: .+/m.test(call.summary), "no summary");
        // "…" is what an unfilled {{tool.value}} turns into.
        // Booked times run out when the test is repeated, so it is fine there.
        if (!s.tools.includes("check_availability"))
          assert(!call.said.join().includes("…"), `unfilled text: ${call.said.join(" | ")}`);
        return `${Object.keys(call.details).length} details, tools: ${Object.keys(call.tools).join(", ")}`;
      });
    }
    await test("practice call with audio", async () => {
      const [first] = scenarios;
      const lines = Math.min(2, first.script.length);
      const call = await bridgeCall({ scenario: first.id, lines, audio: true });
      assert(call.heard.length === lines, `heard ${call.heard.length} of ${lines} lines`);
      return `"${call.heard.at(-1).slice(0, 40)}…"`;
    });
  }

  console.log(c.dim("\n  call log and Deepslate webhooks"));
  const callIds = async () => (await json("/api/calls")).body.calls.map((x) => x.id);
  const remove = (id) => fetch(`${BASE}/api/calls?id=${id}`, { method: "DELETE" });
  await test("save, list and delete a call", async () => {
    const call = {
      id: "smoke-test",
      source: "practice",
      scenario: "Smoke test",
      startedAt: new Date().toISOString(),
      durationSec: 5,
      transcript: [{ who: "caller", text: "Hello" }],
      details: {},
      actions: [],
      responseMs: [],
      summary: null,
    };
    const res = await post("/api/calls", call);
    assert(res.ok && (await callIds()).includes("smoke-test"), `HTTP ${res.status}: ${await res.text()}`);
    await remove("smoke-test");
    assert(!(await callIds()).includes("smoke-test"), "the call was not deleted");
    const bad = await post("/api/calls", { id: "x" });
    assert(bad.status === 400, `expected 400, got ${bad.status}`);
  });
  const token = process.env.WEBHOOK_TOKEN?.trim();
  const hook = (path, body, auth = token && `Bearer ${token}`) =>
    fetch(BASE + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
      body: JSON.stringify(body),
    });
  await test("tool webhook", async () => {
    const event = {
      type: "tool_webhook",
      name: "save_detail",
      callId: "c",
      sessionId: "s",
      transport: { type: "sip" },
    };
    const res = await hook("/api/deepslate/tools", { ...event, parameters: { field: "name", value: "Test" } });
    const body = await res.json();
    assert(res.ok && body.saved === "name", `HTTP ${res.status}: ${JSON.stringify(body)}`);
  });
  await test("call_concluded webhook, delivered twice, shows up once", async () => {
    const t = Date.now();
    const event = {
      type: "call_concluded",
      callId: "smoke-hook",
      sessionId: "smoke-hook",
      startedAt: t - 60_000,
      endedAt: t,
      shortSummary: "Pipe burst",
      summary: "The caller reported a burst pipe.",
      transport: { type: "sip", callingNumber: "anonymous" },
      messages: [
        { type: "text", role: "USER", timestamp: t, text: "A pipe burst." },
        {
          type: "tool_call",
          role: "TOOL_CALL",
          timestamp: t,
          callId: "1",
          toolName: "save_detail",
          parameters: { field: "incident", value: "Burst pipe" },
        },
        {
          type: "tool_call",
          role: "TOOL_CALL",
          timestamp: t,
          callId: "2",
          toolName: "create_case",
          parameters: { type: "claim" },
        },
        {
          type: "tool_result",
          role: "TOOL_CALL_RESULT",
          timestamp: t,
          callId: "2",
          toolName: "create_case",
          text: '{"case_number":"1"}',
        },
      ],
    };
    const first = await hook("/api/deepslate/events", event);
    const second = await hook("/api/deepslate/events", event);
    assert(first.ok && second.ok, `HTTP ${first.status}/${second.status}`);
    const saved = (await json("/api/calls")).body.calls.filter((x) => x.id === "smoke-hook");
    await remove("smoke-hook");
    assert(saved.length === 1, `saved ${saved.length} times`);
    const [call] = saved;
    assert(call.durationSec === 60 && Object.values(call.details).includes("Burst pipe"), JSON.stringify(call));
    assert(call.actions.length === 1 && call.actions[0].result.case_number === "1", JSON.stringify(call.actions));
  });
  if (token)
    await test("webhooks reject a wrong token", async () => {
      const res = await hook("/api/deepslate/tools", { name: "lookup_customer" }, "Bearer wrong");
      assert(res.status === 401, `expected 401, got ${res.status}`);
    });

  console.log(c.dim("\n  toolbox (optional text AI)"));
  await test("chat stream (scripted)", () => chatCheck("mock"));
  await test("plain text stream", async () => {
    const res = await post("/api/chat", {
      provider: "mock",
      format: "text",
      messages: [{ role: "user", content: "A pipe burst" }],
    });
    const text = await res.text();
    assert(res.ok && text.includes("customer number"), `unexpected: ${text}`);
  });
  await test("bad chat body -> 400", async () => {
    const res = await post("/api/chat", { nope: true });
    assert(res.status === 400, `expected 400, got ${res.status}`);
  });
  const { body: taskList } = await json("/api/generate");
  for (const { name } of taskList.tasks) {
    await test(`${name} (scripted)`, async () => {
      const res = await post("/api/generate", {
        task: name,
        provider: "mock",
        input: "Hi, this is Anna Weber. A pipe burst.",
      });
      const body = await res.json();
      assert(res.ok && body.data, `HTTP ${res.status}: ${JSON.stringify(body)}`);
    });
  }
  const transcribeTone = async (provider) => {
    const form = new FormData();
    form.append("file", new Blob([makeWav()], { type: "audio/wav" }), "tone.wav");
    form.append("provider", provider);
    const { res, body } = await json("/api/audio-transcribe", { method: "POST", body: form });
    assert(res.ok, `HTTP ${res.status}: ${body?.error}`);
    return `model ${body.model}`;
  };
  await test("transcribe a recording (scripted)", () => transcribeTone("mock"));
  if (health.features.tts !== "openai") {
    await test("server voice off -> 501 (the browser voice is used)", async () => {
      const res = await post("/api/tts", { text: "hello" });
      assert(res.status === 501, `expected 501, got ${res.status}`);
    });
  }

  if (LIVE) {
    console.log(c.dim("\n  your text AI keys"));
    for (const p of ["anthropic", "openai"]) {
      if (!health.providers[p].configured) {
        skip(p, "no key");
        continue;
      }
      await test(`chat via ${p}`, () => chatCheck(p));
      await test(`structured answer via ${p}`, async () => {
        const res = await post("/api/generate", {
          task: "call_summary",
          provider: p,
          input: "Hi, this is Tom. My bill is wrong.",
        });
        const body = await res.json();
        assert(res.ok, `HTTP ${res.status}: ${body.error}`);
        return `"${body.data.topic}", ${body.ms} ms`;
      });
    }
    if (health.providers.openai.configured) await test("transcribe via openai", () => transcribeTone("openai"));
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
