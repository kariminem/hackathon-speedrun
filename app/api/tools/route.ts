import { z } from "zod";
import { startFreshCall } from "@/lib/server/spreeair-client";
import { runTool, toolDefinitions, TOOLS_BY_NAME } from "@/lib/server/tools";

/**
 * The voice agent's tools over plain HTTP. scripts/deepslate-bridge.mjs calls this during a live call.
 *
 *   GET  /api/tools                    -> { tools: [{ name, title, description, parameters }] }
 *   POST /api/tools { name, input }    -> { name, title, ms, result }
 *   DELETE /api/tools                  -> resets the simulated airline. The bridge does this before each call
 *
 * No login: the bundled tools only touch invented data. Add a check before a tool does something real.
 */
const Body = z.object({ name: z.string().min(1), input: z.record(z.string(), z.unknown()).default({}) });

export function GET() {
  return Response.json({ tools: toolDefinitions() });
}

export function DELETE() {
  startFreshCall();
  return Response.json({ ok: true });
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { name: string, input: object }" }, { status: 400 });
  const { name, input } = parsed.data;
  const tool = TOOLS_BY_NAME.get(name);
  if (!tool)
    return Response.json({ error: `Unknown tool: ${name}`, tools: [...TOOLS_BY_NAME.keys()] }, { status: 404 });
  const started = Date.now();
  try {
    const result = await runTool(name, input);
    return Response.json({ name, title: tool.title, ms: Date.now() - started, result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      const error = err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
      return Response.json({ error }, { status: 400 });
    }
    console.error("[api/tools]", err);
    return Response.json({ error: err instanceof Error ? err.message : "Tool failed" }, { status: 500 });
  }
}
