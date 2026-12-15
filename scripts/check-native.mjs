#!/usr/bin/env node
/**
 * Checks that the platform-specific native binaries for THIS machine are installed.
 * They are optional dependencies, so a lockfile made on another OS/CPU can miss them;
 * setup.sh reinstalls when this fails.
 */
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { platform, arch } = process;
const problems = [];

try {
  const swc = readdirSync("node_modules/@next").filter((d) => d.startsWith(`swc-${platform}-${arch}`));
  if (!swc.length) problems.push(`@next/swc-${platform}-${arch}* (Next.js compiler)`);
} catch {
  problems.push("node_modules/@next missing");
}
for (const mod of ["lightningcss", "@tailwindcss/oxide"]) {
  try {
    require(mod);
  } catch (err) {
    problems.push(`${mod}: ${String(err?.message ?? err).split("\n")[0]}`);
  }
}

if (problems.length) {
  console.error(`Native packages for ${platform}-${arch} not usable:\n  - ${problems.join("\n  - ")}`);
  process.exit(1);
}
console.log(`native binaries OK for ${platform}-${arch}`);
