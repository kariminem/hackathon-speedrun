#!/usr/bin/env node
/**
 * ./run.sh dev : the website (port 3000) and the Deepslate bridge (port 8788) in one terminal.
 * Ctrl+C stops both. Extra arguments go to `next dev`, for example: ./run.sh dev -p 3001
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const portFlag = args.findIndex((a) => a === "-p" || a === "--port");
const port = portFlag >= 0 ? args[portFlag + 1] : (process.env.PORT ?? "3000");
const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next", { paths: [root] });

// Next.js would quietly move to another port, and calls would then reach the wrong server.
const taken = (p) =>
  new Promise((resolve) => {
    const s = net.connect({ port: Number(p), host: "localhost" });
    s.once("connect", () => resolve(true)).once("error", () => resolve(false));
    s.once("connect", () => s.destroy());
  });
for (const p of [port, process.env.BRIDGE_PORT ?? "8788"]) {
  if (!(await taken(p))) continue;
  console.error(`\n✗ Port ${p} is already in use. Close your other ./run.sh dev first (Ctrl+C in that terminal),`);
  console.error(`  or free the port with: lsof -ti:${p} | xargs kill\n`);
  process.exit(1);
}

const start = (file, argv, extraEnv = {}) =>
  spawn(process.execPath, [file, ...argv], { cwd: root, stdio: "inherit", env: { ...process.env, ...extraEnv } });

const site = start(nextBin, ["dev", ...args]);
const bridge = start(path.join(root, "scripts/deepslate-bridge.mjs"), [], {
  APP_URL: process.env.APP_URL ?? `http://localhost:${port}`,
});

let stopping = false;
const stop = (code) => {
  if (stopping) return;
  stopping = true;
  site.kill("SIGTERM");
  bridge.kill("SIGTERM");
  process.exitCode = code;
};
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
site.on("exit", (code) => stop(code ?? 0));
bridge.on("exit", (code) => {
  if (!stopping && code)
    console.error("[deepslate] the bridge stopped, so calls will not work. Fix the error above and restart.");
});
