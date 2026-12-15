#!/usr/bin/env node
/**
 * One-shot "does everything work on this machine?" check:
 *   1. production build (unless --no-build and a build exists)
 *   2. start `next start` on a spare port
 *   3. start the voice bridge in practice mode (never spends credit)
 *   4. run every smoke test, then shut both down
 *   ./run.sh verify           ./run.sh verify --no-build
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const PORT = Number(process.env.VERIFY_PORT ?? 3123);
// Real environment variables win over .env.local, so this keeps the check offline and free.
const PRACTICE = args.includes("--live") ? {} : { AI_PROVIDER: "mock" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next", { paths: [root] });

const run = (cmdArgs, label) => {
  console.log(`\n▶ ${label}`);
  const r = spawnSync(process.execPath, [nextBin, ...cmdArgs], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (r.status !== 0) {
    console.error(`\n✗ ${label} failed`);
    process.exit(r.status ?? 1);
  }
};

if (!args.includes("--no-build") || !existsSync(path.join(root, ".next", "BUILD_ID"))) run(["build"], "next build");

console.log(`\n▶ starting production server on :${PORT}`);
const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, ...PRACTICE, NEXT_TELEMETRY_DISABLED: "1" },
});
const BRIDGE_PORT = String(PORT + 1);
const bridge = spawn(process.execPath, [path.join(root, "scripts/deepslate-bridge.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, ...PRACTICE, BRIDGE_PORT, APP_URL: `http://localhost:${PORT}` },
});
let serverLog = "";
for (const p of [server, bridge]) {
  p.stdout.on("data", (d) => (serverLog += d));
  p.stderr.on("data", (d) => (serverLog += d));
}
const stop = () => {
  for (const p of [server, bridge]) if (!p.killed) p.kill("SIGTERM");
};
process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

const base = `http://localhost:${PORT}`;
const deadline = Date.now() + 60_000;
let up = false;
while (Date.now() < deadline) {
  try {
    const r = await fetch(`${base}/api/health`);
    if (r.ok) {
      up = true;
      break;
    }
  } catch {
    /* not up yet */
  }
  if (server.exitCode !== null) break;
  await new Promise((r) => setTimeout(r, 500));
}
if (!up) {
  console.error("✗ server did not start:\n" + serverLog);
  stop();
  process.exit(1);
}

process.env.BASE_URL = base;
process.env.BRIDGE_URL = `ws://localhost:${BRIDGE_PORT}`;
const { runSmoke } = await import("./smoke.mjs");
const ok = await runSmoke();
stop();
if (ok) console.log("✅ Everything works on this machine. Run `./run.sh dev` and open http://localhost:3000\n");
else
  console.log(
    "❌ Some checks failed. Scroll up for details. Server log:\n" + serverLog.split("\n").slice(-30).join("\n"),
  );
process.exit(ok ? 0 : 1);
