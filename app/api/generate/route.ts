import { z } from "zod";
import { modelFor, ProviderError, resolveProvider } from "@/lib/server/env";
import { friendlyError, runTask } from "@/lib/server/ai/llm";
import { TASK_NAMES, TASKS, type TaskName } from "@/lib/tasks";

export const maxDuration = 60;

const Body = z.object({
  task: z.enum(TASK_NAMES as [TaskName, ...TaskName[]]),
  input: z.string().min(1, "input must not be empty"),
  instructions: z.string().optional(),
  provider: z.string().optional(),
});

/** GET /api/generate - list available tasks (handy for discovery + smoke tests). */
export function GET() {
  return Response.json({
    tasks: TASK_NAMES.map((name) => ({ name, description: TASKS[name].description })),
    usage: 'POST { "task": "call_summary", "input": "...", "provider"?: "auto|anthropic|openai|mock" }',
  });
}

/**
 * POST /api/generate - structured JSON extraction / agent helper.
 * Returns { task, provider, model, ms, data } where data matches the task's Zod schema.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      {
        error: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
        tasks: TASK_NAMES,
      },
      { status: 400 },
    );
  }
  const { task, input, instructions } = parsed.data;

  let provider;
  try {
    provider = resolveProvider(parsed.data.provider);
  } catch (err) {
    if (err instanceof ProviderError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }

  const started = Date.now();
  try {
    const data = await runTask(provider, task, input, instructions);
    // Validate again server-side so the client can trust the shape.
    const checked = TASKS[task].schema.parse(data);
    return Response.json({ task, provider, model: modelFor(provider), ms: Date.now() - started, data: checked });
  } catch (err) {
    console.error("[api/generate]", err);
    const { message, status } = friendlyError(err);
    return Response.json({ error: message, task, provider }, { status });
  }
}
