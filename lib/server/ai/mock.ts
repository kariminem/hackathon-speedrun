import { sizePvSystem, type SizingResult } from "@/lib/energy";
import type { TaskName, TaskOutput } from "@/lib/tasks";
import type { ChatTurn, StreamEvent } from "./types";

/**
 * Mock provider: realistic, instant, free. Used automatically when no API key
 * is configured, so the UI never breaks during a demo. Force it with provider: "mock".
 */

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

function num(re: RegExp, text: string): number | null {
  const m = text.match(re);
  if (!m) return null;
  return Number(m[1].replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
}

const fmt = (n: number) => n.toLocaleString("en-US");

/** Pull the sizing object out of a JSON task input like {"lead":…,"sizing":{…}} (workflow step 4). */
function sizingFrom(text: string): SizingResult | null {
  try {
    const parsed = JSON.parse(text) as { sizing?: SizingResult };
    return parsed?.sizing && typeof parsed.sizing.kwp === "number" ? parsed.sizing : null;
  } catch {
    return null;
  }
}

function pickAnswer(question: string): string {
  const q = question.toLowerCase();
  if (/solar|pv|kwp|roof|dach|photovolta/.test(q)) {
    // Real numbers from lib/energy.ts, so mock chat, agent and workflow never disagree on stage.
    const kwh = num(/(\d{1,2}[.,]?\d{3}|\d{3,5})\s*kwh/i, question) ?? 4500;
    const m2 = num(/(\d+[.,]?\d*)\s*(?:m²|m2|qm|square)/i, question);
    const orientation = /ost.?west|east.?west/.test(q) ? "east_west" : "south";
    const s = sizePvSystem({ annualConsumptionKwh: kwh, roofAreaM2: m2, orientation, wantsBattery: true });
    return [
      "Here's a quick sizing (computed by `lib/energy.ts`):",
      "",
      "| Input | Value |",
      "|---|---|",
      `| Annual consumption | ${fmt(s.consumptionKwh)} kWh |`,
      `| Specific yield (${orientation === "south" ? "south roof" : "east-west roof"}) | ~${fmt(s.specificYield)} kWh/kWp |`,
      `| Recommended PV size | **${s.kwp} kWp** (${s.panels} × ${s.panelWatt} W panels) |`,
      `| Battery | ${s.batteryKwh} kWh |`,
      "",
      `**Why:** sizing PV well above consumption with a battery lifts self-consumption to ~${s.selfConsumptionPct}% and autarky to ~${s.autarkyPct}%.` +
        (s.roofLimited ? " The roof area is the limit here." : ""),
      `Expected savings are **€${fmt(s.annualSavingsEur)} / year** on ~€${fmt(s.costEur)} upfront: payback in about **${s.paybackYears} years**.`,
      "",
      "Next step: book a remote roof check from satellite imagery, then a site visit.",
    ].join("\n");
  }
  if (/heat ?pump|wärmepumpe|heating|heizung/.test(q)) {
    return "For a 140 m² house built after 1995, an **8-10 kW air-to-water heat pump** is typical. With a seasonal COP of ~3.5, 15,000 kWh of heat needs ~4,300 kWh of electricity. Pairing it with PV covers 25-35% of that directly.";
  }
  if (/battery|speicher|storage/.test(q)) {
    const kwh = num(/(\d{1,2}[.,]?\d{3}|\d{3,5})\s*kwh/i, question) ?? 4500;
    const without = sizePvSystem({ annualConsumptionKwh: kwh, orientation: "south", wantsBattery: false });
    const withBat = sizePvSystem({ annualConsumptionKwh: kwh, orientation: "south", wantsBattery: true });
    return `Rule of thumb: about **1 kWh of battery per 1,000 kWh of annual consumption**, capped near the PV size. For a ${fmt(kwh)} kWh household that's a **${withBat.batteryKwh} kWh** battery, lifting self-consumption from ~${without.selfConsumptionPct}% to ~${withBat.selfConsumptionPct}%.`;
  }
  if (/call|voice|phone|appointment|termin|anruf/.test(q)) {
    return "Sure, I can book that. I have **Thursday 10:00** or **Friday 14:30** for a site visit in your area. Which works better? I'll send a confirmation by SMS.";
  }
  if (/^(hi|hello|hey|hallo|moin)\b/.test(q)) {
    return "Hi! I'm your energy assistant. Ask me to size a solar system, compare heat pumps, summarise a call, or search the knowledge base.";
  }
  return `You asked: "${question.slice(0, 160)}"\n\nThis is a **mock response**, streamed token by token like a real model. Wire up a key and the same UI shows real answers.`;
}

export async function* streamMock(turns: ChatTurn[], signal?: AbortSignal): AsyncGenerator<StreamEvent> {
  const last = [...turns].reverse().find((t) => t.role === "user")?.content ?? "";
  const reasoning = "Reading the question, checking which numbers matter, drafting a concise answer.";
  for (const word of reasoning.split(/(?<= )/)) {
    await sleep(12, signal);
    yield { type: "reasoning", delta: word };
  }
  const answer =
    pickAnswer(last) + "\n\n_Mock mode: add `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` to `.env.local` for real answers._";
  // Split into word-ish tokens, keeping whitespace and newlines.
  for (const token of answer.match(/\S+\s*|\s+/g) ?? []) {
    await sleep(18, signal);
    yield { type: "text", delta: token };
  }
}

// ---- Structured mocks (lightly parse the input so demos feel alive) ---------

const CITIES = [
  "Berlin",
  "Potsdam",
  "Hamburg",
  "München",
  "Munich",
  "Köln",
  "Leipzig",
  "Dresden",
  "Augsburg",
  "Frankfurt",
  "Stuttgart",
];

export function mockTask<T extends TaskName>(task: T, input: string): TaskOutput<T> {
  const text = input || "";
  const lower = text.toLowerCase();
  const isGerman = /\b(ich|wir|und|haben|unser|hallo|dach|möchten)\b/i.test(text);

  const out: { [K in TaskName]: () => TaskOutput<K> } = {
    solar_lead: () => {
      const interested: TaskOutput<"solar_lead">["interested_in"] = [];
      if (/solar|pv|photovolta|panel/.test(lower) || interested.length === 0) interested.push("solar_pv");
      if (/batter|speicher|storage/.test(lower)) interested.push("battery");
      if (/heat ?pump|wärmepumpe/.test(lower)) interested.push("heat_pump");
      if (/wallbox|ev|charger|e-auto|elektroauto/.test(lower)) interested.push("ev_charger");
      const name =
        text.match(/(?:my name is|ich bin|hier ist|this is)\s+([A-ZÄÖÜ][\wäöüß]+(?:\s+[A-ZÄÖÜ][\wäöüß]+)?)/i)?.[1] ??
        null;
      return {
        customer_name: name,
        phone: text.match(/(\+?\d[\d\s/-]{7,}\d)/)?.[1] ?? null,
        email: text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? null,
        city: CITIES.find((c) => text.includes(c)) ?? null,
        property_type: /firma|company|office|commercial|gewerbe/.test(lower) ? "commercial" : "single_family",
        roof_area_m2: num(/(\d+[.,]?\d*)\s*(?:m²|m2|qm|square)/i, text),
        roof_orientation: /ost.?west|east.?west/.test(lower)
          ? "east_west"
          : /süd|south/.test(lower)
            ? "south"
            : "unknown",
        annual_consumption_kwh: num(/(\d{1,2}[.,]?\d{3}|\d{3,5})\s*kwh/i, text),
        interested_in: interested,
        budget_eur: num(/(\d{1,3}[.,]?\d{3})\s*(?:€|eur|euro)/i, text),
        timeline: /asap|sofort|schnell|soon/.test(lower) ? "As soon as possible" : null,
        urgency: /asap|sofort|urgent|dringend/.test(lower) ? "high" : "medium",
        language: isGerman ? "de" : "en",
        summary: "Homeowner interested in a rooftop PV system (mock extraction - add an API key for real extraction).",
        next_step: "Call back within 24h to schedule a remote roof assessment.",
      };
    },
    call_summary: () => ({
      customer_name: null,
      intent: /termin|appointment|visit|besuch/.test(lower) ? "appointment" : "quote_request",
      sentiment: /angry|ärger|bad|schlecht|complain/.test(lower) ? "negative" : "positive",
      language: isGerman ? "de" : "en",
      summary: "Caller asked about a solar + battery offer and agreed to a site visit (mock).",
      action_items: ["Send offer PDF", "Confirm site visit by SMS", "Add lead to CRM"],
      follow_up_required: true,
    }),
    proposal: () => {
      const isGerman =
        /"language"\s*:\s*"de"/.test(text) || /\b(ich|wir|und|haben|unser|hallo|dach|möchten)\b/i.test(text);
      const sz =
        sizingFrom(text) ?? sizePvSystem({ annualConsumptionKwh: 4500, orientation: "south", wantsBattery: true });
      const kwpDe = String(sz.kwp).replace(".", ",");
      return {
        subject: isGerman ? `Ihr Angebot für eine ${kwpDe} kWp Solaranlage` : `Your ${sz.kwp} kWp solar proposal`,
        greeting: isGerman ? "Hallo," : "Hi there,",
        body_paragraphs: [
          isGerman
            ? `vielen Dank für Ihr Interesse. Basierend auf Ihrem Verbrauch haben wir eine Anlage ausgelegt, mit der Sie rund ${sz.autarkyPct} % Ihres Stroms selbst erzeugen.`
            : `thanks for your interest. Based on your consumption we sized a system that covers roughly ${sz.autarkyPct}% of your electricity.`,
          isGerman
            ? "Alle Zahlen sind eine erste Schätzung. Nach einem kurzen Vor-Ort-Termin erhalten Sie ein verbindliches Angebot."
            : "These numbers are a first estimate; a short site visit turns them into a binding quote.",
        ],
        highlights: [
          `${sz.kwp} kWp PV · ${sz.panels} panels`,
          ...(sz.batteryKwh > 0 ? [`${sz.batteryKwh} kWh battery`] : []),
          `~€${fmt(sz.annualSavingsEur)} savings / year`,
          `~${sz.paybackYears} year payback`,
        ],
        call_to_action: isGerman
          ? "Antworten Sie einfach mit Ihrem Wunschtermin."
          : "Just reply with a time that suits you for a site visit.",
        sign_off: isGerman ? "Viele Grüße, Ihr Solar-Team" : "Best, the Solar Team",
      };
    },
    agent_plan: () => ({
      goal: text.slice(0, 120) || "Qualify an inbound lead",
      steps: [
        { title: "Transcribe call", description: "Convert the caller's audio to text.", tool: "api_call" },
        { title: "Extract lead", description: "Pull structured fields from the transcript.", tool: "llm" },
        { title: "Size system", description: "Compute kWp, battery and savings.", tool: "calculate" },
        { title: "Search knowledge base", description: "Find matching products and subsidies.", tool: "search" },
        { title: "Review & send", description: "Human approves the draft proposal.", tool: "human_review" },
      ],
      risks: ["Missing consumption data", "Roof shading unknown"],
    }),
    extract: () => ({
      title: text.split(/[.!?\n]/)[0]?.slice(0, 80) || "Untitled",
      key_points: text
        .split(/[.!?\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4),
      entities: CITIES.filter((c) => text.includes(c)).map((name) => ({ name, type: "place" as const })),
      sentiment: "neutral",
    }),
  };
  return out[task]() as TaskOutput<T>;
}

export const MOCK_TRANSCRIPT =
  "Hallo, hier ist Anna Weber aus Potsdam. Wir haben ein Einfamilienhaus mit etwa 45 m² Süddach " +
  "und verbrauchen rund 4.500 kWh im Jahr. Wir interessieren uns für eine Solaranlage mit Speicher " +
  "und vielleicht später eine Wallbox. Können Sie mich zurückrufen? Meine Nummer ist 0151 2345 6789.";
