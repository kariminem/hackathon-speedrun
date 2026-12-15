import { z } from "zod";
import { sizePvSystem } from "@/lib/energy";
import { searchKnowledgeBase } from "@/lib/knowledge-base";
import { calls, hourlyToday, monthlyEnergy } from "@/lib/mock-data";

/**
 * Agent tools, defined ONCE (Zod schema + run function) and adapted per provider in
 * app/api/agent/route.ts. To give the agent a new capability, add an entry here,
 * e.g. a real API call to a partner (CRM, Needle search, Reonic data, ...).
 *
 * Keep inputs simple (strings, numbers, booleans, enums) and return small JSON.
 */

export type AgentTool<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string; // shown in the timeline
  description: string; // the model reads this - say WHEN to use the tool
  schema: S;
  run: (input: z.infer<S>) => Promise<unknown> | unknown;
};

const tool = <S extends z.ZodObject>(t: AgentTool<S>) => t;

export const AGENT_TOOLS = [
  tool({
    name: "search_knowledge_base",
    title: "Search knowledge base",
    description:
      "Search internal company docs (SOPs, datasheets, policies, past emails). Use before answering questions about products, processes or policies.",
    schema: z.object({ query: z.string().describe("Keywords, e.g. 'battery sizing' or 'wallbox grid'") }),
    run: ({ query }) =>
      searchKnowledgeBase(query, 3).map(({ id, title, source, snippet }) => ({ id, title, source, snippet })),
  }),
  tool({
    name: "size_pv_system",
    title: "Size PV system",
    description:
      "Calculate solar PV size, battery, yield, savings and payback for a household. Use whenever a customer asks about solar or you need numbers for a proposal.",
    schema: z.object({
      annual_consumption_kwh: z.number().nullable().describe("Yearly electricity use in kWh, null if unknown"),
      roof_area_m2: z.number().nullable(),
      orientation: z.enum(["south", "east_west", "east", "west", "north", "flat", "unknown"]),
      battery: z.boolean(),
      heat_pump: z.boolean(),
      ev_charger: z.boolean(),
    }),
    run: (i) =>
      sizePvSystem({
        annualConsumptionKwh: i.annual_consumption_kwh,
        roofAreaM2: i.roof_area_m2,
        orientation: i.orientation,
        wantsBattery: i.battery,
        wantsHeatPump: i.heat_pump,
        wantsEvCharger: i.ev_charger,
      }),
  }),
  tool({
    name: "get_energy_data",
    title: "Fetch energy data",
    description: "Get fleet energy production/consumption data: monthly (MWh, 12 months) or hourly (MW, today).",
    schema: z.object({ period: z.enum(["monthly", "hourly"]) }),
    run: ({ period }) => (period === "monthly" ? monthlyEnergy() : hourlyToday()),
  }),
  tool({
    name: "get_recent_calls",
    title: "Fetch voice-agent calls",
    description:
      "List the most recent phone calls handled by the AI voice agent, with intent, sentiment and resolution.",
    schema: z.object({ limit: z.number().describe("How many calls, 1-20") }),
    run: ({ limit }) => calls(Math.min(Math.max(Math.round(limit) || 5, 1), 20)),
  }),
  tool({
    name: "create_crm_lead",
    title: "Create CRM lead",
    description:
      "Save a qualified lead to the CRM. Use once you know at least the customer's name or city and what they want.",
    schema: z.object({
      name: z.string().nullable(),
      city: z.string().nullable(),
      product: z.string().describe("e.g. 'PV + Battery'"),
      estimated_value_eur: z.number().nullable(),
      notes: z.string(),
    }),
    // Simulated side effect - replace with a real API call at the hackathon.
    run: (lead) => ({ ok: true, id: `L-${Math.floor(2000 + Math.random() * 7000)}`, ...lead }),
  }),
];

export const TOOLS_BY_NAME = new Map(AGENT_TOOLS.map((t) => [t.name, t]));

export async function runTool(name: string, rawInput: unknown) {
  const t = TOOLS_BY_NAME.get(name);
  if (!t) throw new Error(`Unknown tool: ${name}`);
  const input = t.schema.parse(rawInput); // never trust model-supplied input unvalidated
  return (t as AgentTool).run(input);
}
