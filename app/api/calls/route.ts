import { z } from "zod";
import { sampleCalls, type CallRecord } from "@/lib/calls";
import { clearCalls, deleteCall, listCalls, upsertCall } from "@/lib/server/calls-store";

export const dynamic = "force-dynamic";

const Summary = z.object({
  summary: z.string(),
  topic: z.string(),
  mood: z.enum(["positive", "neutral", "negative"]),
  resolved: z.boolean(),
  next_steps: z.array(z.string()),
});

const Body = z.object({
  id: z.string().min(1).max(100),
  source: z.enum(["live", "practice"]),
  scenario: z.string(),
  startedAt: z.iso.datetime(),
  durationSec: z.number().nonnegative(),
  transcript: z.array(z.object({ who: z.enum(["caller", "agent", "note"]), text: z.string() })),
  details: z.record(z.string(), z.string()),
  actions: z.array(z.object({ title: z.string(), name: z.string(), input: z.unknown(), result: z.unknown() })),
  responseMs: z.array(z.number()),
  summary: Summary.nullable(),
});

/** GET /api/calls?samples=1 - finished calls, newest first. Samples fill the page before the first call. */
export async function GET(req: Request) {
  const own = await listCalls();
  const withSamples = new URL(req.url).searchParams.get("samples") === "1";
  return Response.json({ calls: withSamples ? [...own, ...sampleCalls()] : own });
}

/** POST /api/calls - the Live call page saves a call here when you hang up. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const error = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    return Response.json({ error }, { status: 400 });
  }
  await upsertCall(parsed.data as CallRecord);
  return Response.json({ saved: parsed.data.id });
}

/** DELETE /api/calls forgets all your own calls, ?id=... only one. Samples stay. */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  await (id ? deleteCall(id) : clearCalls());
  return Response.json({ deleted: id ?? "all" });
}
