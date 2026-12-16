import { z } from "zod";
import { runTool, TOOLS_BY_NAME } from "@/lib/server/tools";
import { webhookAllowed } from "@/lib/server/webhook-auth";

/**
 * POST /api/deepslate/tools - "tool webhook" for assistants that run on Deepslate's platform.
 * Deepslate sends { type: "tool_webhook", name, callId, sessionId, transport, parameters } and reads the
 * body we return as the tool result. An error status would reach the agent only as a generic error, so
 * problems are returned as a normal answer the agent can act on.
 * https://docs.deepslate.eu/api-reference/tool-webhooks
 */
const Body = z.object({ name: z.string(), parameters: z.record(z.string(), z.unknown()).default({}) });

export async function POST(req: Request) {
  if (!webhookAllowed(req)) return Response.json({ error: "Wrong or missing token" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { name, parameters }" }, { status: 400 });
  const { name, parameters } = parsed.data;
  if (!TOOLS_BY_NAME.has(name)) return Response.json({ error: `Unknown tool: ${name}` });
  try {
    const { screen: _screen, ...result } = (await runTool(name, parameters)) as Record<string, unknown>;
    return Response.json(result);
  } catch (err) {
    const error =
      err instanceof z.ZodError
        ? err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
        : "The tool failed. Apologise and continue without it.";
    if (!(err instanceof z.ZodError)) console.error("[deepslate/tools]", err);
    return Response.json({ error });
  }
}
