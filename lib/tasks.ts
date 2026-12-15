import { z } from "zod";

/**
 * Structured-generation tasks for POST /api/generate.
 *
 * Add a task = add an entry here (schema + system prompt). It is then callable as
 *   fetch("/api/generate", { method: "POST", body: JSON.stringify({ task: "my_task", input: "..." }) })
 *
 * Schema rules that keep BOTH Claude and OpenAI structured outputs happy:
 *   - use .nullable() instead of .optional() (every key is always present)
 *   - avoid min/max/regex constraints; validate business rules in code
 *
 * This file has no secrets, so client components may import the types.
 */

export const SolarLeadSchema = z.object({
  customer_name: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  city: z.string().nullable(),
  property_type: z.enum(["single_family", "multi_family", "commercial", "farm", "unknown"]),
  roof_area_m2: z.number().nullable(),
  roof_orientation: z.enum(["south", "east_west", "east", "west", "north", "flat", "unknown"]),
  annual_consumption_kwh: z.number().nullable(),
  interested_in: z.array(z.enum(["solar_pv", "battery", "heat_pump", "ev_charger"])),
  budget_eur: z.number().nullable(),
  timeline: z.string().nullable(),
  urgency: z.enum(["low", "medium", "high"]),
  language: z.string().describe("ISO 639-1 code of the customer's language, e.g. de or en"),
  summary: z.string().describe("One or two sentences for the installer"),
  next_step: z.string().describe("The single best next action for the sales team"),
});

export const CallSummarySchema = z.object({
  customer_name: z.string().nullable(),
  intent: z.enum(["appointment", "quote_request", "support", "billing", "complaint", "other"]),
  sentiment: z.enum(["positive", "neutral", "negative"]),
  language: z.string(),
  summary: z.string(),
  action_items: z.array(z.string()),
  follow_up_required: z.boolean(),
});

export const ProposalSchema = z.object({
  subject: z.string(),
  greeting: z.string(),
  body_paragraphs: z.array(z.string()),
  highlights: z.array(z.string()).describe("3-5 short bullet points with concrete numbers"),
  call_to_action: z.string(),
  sign_off: z.string(),
});

export const AgentPlanSchema = z.object({
  goal: z.string(),
  steps: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      tool: z.enum(["llm", "search", "calculate", "api_call", "human_review"]),
    }),
  ),
  risks: z.array(z.string()),
});

export const ExtractSchema = z.object({
  title: z.string(),
  key_points: z.array(z.string()),
  entities: z.array(
    z.object({
      name: z.string(),
      type: z.enum(["person", "company", "place", "product", "date", "amount", "other"]),
    }),
  ),
  sentiment: z.enum(["positive", "neutral", "negative", "mixed"]),
});

export const TASKS = {
  solar_lead: {
    description: "Extract a renewable-energy sales lead from a call transcript, email or note.",
    schema: SolarLeadSchema,
    system:
      "You are an intake agent for a solar, battery and heat-pump installer. Extract a structured lead " +
      "from the customer's message or call transcript. The input may be German or English. " +
      "Use null for anything not stated; never invent contact details. Convert units (e.g. MWh to kWh).",
  },
  call_summary: {
    description: "Summarise a voice-agent phone call into intent, sentiment and action items.",
    schema: CallSummarySchema,
    system:
      "You analyse transcripts of phone calls handled by an AI voice agent for an energy company. " +
      "Summarise the call for a human colleague. Be concise and factual.",
  },
  proposal: {
    description: "Draft a short, friendly customer proposal email from lead + sizing data.",
    schema: ProposalSchema,
    system:
      "You write concise, warm proposal emails for a renewable-energy installer. Write in the customer's " +
      "language (German if language is 'de'). Use the provided numbers exactly; do not invent prices.",
  },
  agent_plan: {
    description: "Break a goal into an executable multi-step agent plan.",
    schema: AgentPlanSchema,
    system:
      "You are a planning module for an AI agent. Break the user's goal into 3-6 concrete steps, " +
      "each tagged with the tool it needs. List the main risks.",
  },
  extract: {
    description: "Generic extraction: title, key points, entities, sentiment from any text.",
    schema: ExtractSchema,
    system: "Extract the key information from the user's text.",
  },
} as const;

export type TaskName = keyof typeof TASKS;
export const TASK_NAMES = Object.keys(TASKS) as TaskName[];
export type TaskOutput<T extends TaskName> = z.infer<(typeof TASKS)[T]["schema"]>;

export type SolarLead = z.infer<typeof SolarLeadSchema>;
export type CallSummary = z.infer<typeof CallSummarySchema>;
export type Proposal = z.infer<typeof ProposalSchema>;
export type AgentPlan = z.infer<typeof AgentPlanSchema>;
