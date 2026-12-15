import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CallRecord } from "@/lib/calls";

/**
 * Finished calls, kept in .data/calls.json (gitignored) so they survive a restart.
 * One laptop, one demo: no database needed.
 */
const FILE = path.join(process.cwd(), ".data", "calls.json");
const MAX_CALLS = 200;

const g = globalThis as unknown as { __callsQueue?: Promise<unknown> };

export async function listCalls(): Promise<CallRecord[]> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as CallRecord[];
  } catch {
    return []; // no file yet
  }
}

async function save(calls: CallRecord[]) {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(calls.slice(0, MAX_CALLS), null, 2));
}

/** One change at a time, so two calls ending together do not overwrite each other. */
function queued<T>(job: () => Promise<T>): Promise<T> {
  const next = (g.__callsQueue ?? Promise.resolve()).then(job, job);
  g.__callsQueue = next.catch(() => {});
  return next;
}

/** Add a call, or replace the one with the same id (Deepslate may deliver a webhook twice). */
export const upsertCall = (call: CallRecord) =>
  queued(async () => {
    const others = (await listCalls()).filter((c) => c.id !== call.id);
    await save([call, ...others].sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
  });

export const deleteCall = (id: string) => queued(async () => save((await listCalls()).filter((c) => c.id !== id)));
export const clearCalls = () => queued(() => save([]));
