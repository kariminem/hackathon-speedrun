import { buildPrompt, SCENARIOS } from "@/lib/scenarios";
import { toolDefinitions } from "@/lib/server/tools";

export const dynamic = "force-dynamic"; // the prompt contains today's date

/** GET /api/scenarios - every scenario with its full prompt and tools, for the scripts in scripts/. */
export function GET() {
  return Response.json({
    scenarios: SCENARIOS.map((s) => ({ ...s, prompt: buildPrompt(s), toolDefinitions: toolDefinitions(s.tools) })),
  });
}
