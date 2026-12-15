import { z } from "zod";

/**
 * Structured-generation tasks for POST /api/generate. Optional: they need an Anthropic or
 * OpenAI-compatible key. Live call summaries do NOT use this, Deepslate writes those itself.
 *
 * Add a task = add an entry here, plus a scripted answer in lib/server/ai/mock.ts. Schema rules:
 *   - use .nullable() instead of .optional() (every key is always present)
 *   - avoid min/max/regex constraints; validate business rules in code
 */

export const CallAnalysisSchema = z.object({
  customer_name: z.string().nullable(),
  topic: z.string().describe("Two or three words"),
  mood: z.enum(["positive", "neutral", "negative"]),
  language: z.string().describe("ISO 639-1 code, e.g. de or en"),
  summary: z.string(),
  action_items: z.array(z.string()),
  follow_up_required: z.boolean(),
});

export const FollowUpSchema = z.object({ subject: z.string(), body: z.string() });

export const TestCallersSchema = z.object({
  callers: z.array(
    z.object({
      persona: z.string().describe("Who is calling and what makes them difficult"),
      opening_line: z.string(),
      checks: z.string().describe("What a good agent must do on this call"),
    }),
  ),
});

export const TASKS = {
  call_summary: {
    description: "Summarise a call transcript into topic, mood and action items.",
    schema: CallAnalysisSchema,
    system:
      "You analyse transcripts of phone calls handled by an AI voice agent. Summarise the call for a human " +
      "colleague. Be short and factual. Use null for anything that was not said.",
  },
  follow_up: {
    description: "Draft the short follow-up email after a call.",
    schema: FollowUpSchema,
    system:
      "You write short, warm follow-up emails after a customer call, in the customer's language. Use only facts " +
      "from the transcript. Never promise money, dates or decisions that were not stated.",
  },
  test_callers: {
    description: "Invent difficult callers to test a voice agent with.",
    schema: TestCallersSchema,
    system:
      "You test AI phone agents. From the agent description, invent four realistic and different callers who would " +
      "expose weaknesses: someone who interrupts, changes their mind, mumbles numbers or asks off-topic questions.",
  },
} as const;

export type TaskName = keyof typeof TASKS;
export const TASK_NAMES = Object.keys(TASKS) as TaskName[];
export type TaskOutput<T extends TaskName> = z.infer<(typeof TASKS)[T]["schema"]>;
export type CallAnalysis = z.infer<typeof CallAnalysisSchema>;
