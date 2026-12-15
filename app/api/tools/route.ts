import { z } from "zod";
import { AGENT_TOOLS, runTool, TOOLS_BY_NAME } from "@/lib/server/agent/tools";

/**
 * The agent tools over plain HTTP, so anything outside Next.js (the Deepslate voice
 * bridge, a Python script, a webhook) uses the SAME tools as /api/agent.
 *
 *   GET  /api/tools                    -> { tools: [{ name, title, description, parameters }] }
 *   POST /api/tools { name, input }    -> { name, ms, result }
 *
 * No auth: the bundled tools are read-only or simulated. Add a check before wiring up
 * a tool with real side effects, especially if you share a tunnel URL.
 */
const Body = z.object({ name: z.string().min(1), input: z.record(z.string(), z.unknown()).default({}) });

export function GET() {
  return Response.json({
    tools: AGENT_TOOLS.map((t) => {
      const { $schema: _schema, ...parameters } = z.toJSONSchema(t.schema);
      return { name: t.name, title: t.title, description: t.description, parameters };
    }),
  });
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { name: string, input: object }" }, { status: 400 });
  const { name, input } = parsed.data;
  if (!TOOLS_BY_NAME.has(name)) {
    return Response.json({ error: `Unknown tool: ${name}`, tools: [...TOOLS_BY_NAME.keys()] }, { status: 404 });
  }
  const started = Date.now();
  try {
    return Response.json({ name, ms: Date.now() - started, result: await runTool(name, input) });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") },
        { status: 400 },
      );
    }
    console.error("[api/tools]", err);
    return Response.json({ error: err instanceof Error ? err.message : "Tool failed" }, { status: 500 });
  }
}
