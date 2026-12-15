/**
 * Deterministic mock data for energy / installer / voice-agent dashboards.
 * Same seed -> same data, so screenshots and demos are reproducible.
 * Safe to import on client and server.
 */

export type Kpi = {
  id: string;
  label: string;
  value: number;
  unit?: string;
  format: "number" | "currency" | "percent" | "ms";
  delta: number; // % change vs previous period
  goodWhen: "up" | "down";
  hint: string;
};
export type MonthlyEnergy = { month: string; production: number; consumption: number };
export type HourlyPoint = { hour: string; solar: number; load: number };
export type LeadStage = "New" | "Qualified" | "Site visit" | "Quote sent" | "Won";
export type Lead = {
  id: string;
  name: string;
  city: string;
  product: "PV" | "PV + Battery" | "Heat pump" | "Wallbox" | "PV + Heat pump";
  systemKwp: number;
  valueEur: number;
  stage: LeadStage;
  source: "Voice agent" | "Web form" | "Referral" | "Email";
  score: number;
  createdAt: string;
};
export type Call = {
  id: string;
  caller: string;
  language: "de" | "en" | "fr" | "nl" | "pl";
  durationSec: number;
  intent: "Appointment" | "Quote request" | "Support" | "Billing";
  sentiment: "positive" | "neutral" | "negative";
  resolved: boolean;
  latencyMs: number;
  startedAt: string;
};
export type Activity = { id: string; kind: "call" | "lead" | "agent" | "install"; text: string; at: string };

// ---- seeded RNG --------------------------------------------------------------
export function rng(seed = 42) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    float: (min: number, max: number, d = 1) => Math.round((next() * (max - min) + min) * 10 ** d) / 10 ** d,
    pick: <T>(arr: readonly T[]) => arr[Math.floor(next() * arr.length)],
  };
}

const FIRST = [
  "Anna",
  "Lukas",
  "Mia",
  "Jonas",
  "Lea",
  "Felix",
  "Emma",
  "Paul",
  "Sofia",
  "Max",
  "Clara",
  "Ben",
  "Lina",
  "Noah",
];
const LAST = [
  "Weber",
  "Schmidt",
  "Müller",
  "Fischer",
  "Wagner",
  "Becker",
  "Hoffmann",
  "Koch",
  "Richter",
  "Klein",
  "Wolf",
  "Neumann",
];
const CITIES = [
  "Berlin",
  "Potsdam",
  "Hamburg",
  "Munich",
  "Leipzig",
  "Dresden",
  "Cologne",
  "Augsburg",
  "Frankfurt",
  "Stuttgart",
];
const STAGES: LeadStage[] = ["New", "Qualified", "Site visit", "Quote sent", "Won"];
const PRODUCTS: Lead["product"][] = ["PV", "PV + Battery", "PV + Battery", "Heat pump", "Wallbox", "PV + Heat pump"];
const SOURCES: Lead["source"][] = ["Voice agent", "Voice agent", "Web form", "Referral", "Email"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Share of annual PV yield per month in Germany (sums to ~1).
const SOLAR_SHARE = [0.025, 0.045, 0.08, 0.11, 0.13, 0.135, 0.135, 0.12, 0.09, 0.06, 0.03, 0.02];
const LOAD_SHARE = [0.105, 0.095, 0.09, 0.08, 0.075, 0.07, 0.07, 0.072, 0.078, 0.085, 0.09, 0.09];

const isoMinusMinutes = (now: number, minutes: number) => new Date(now - minutes * 60_000).toISOString();

export function monthlyEnergy(seed = 42, fleetKwp = 10_400): MonthlyEnergy[] {
  const r = rng(seed);
  const annualYield = fleetKwp * 930; // kWh
  const annualLoad = annualYield * 0.82;
  return MONTHS.map((month, i) => ({
    month,
    production: Math.round((annualYield * SOLAR_SHARE[i] * r.float(0.92, 1.08, 3)) / 1000), // MWh
    consumption: Math.round((annualLoad * LOAD_SHARE[i] * r.float(0.95, 1.05, 3)) / 1000),
  }));
}

/** A winter day in Berlin: sun from ~08:00 to ~16:00. Units: MW across the fleet. */
export function hourlyToday(seed = 42, fleetKwp = 10_400): HourlyPoint[] {
  const r = rng(seed + 7);
  return Array.from({ length: 24 }, (_, h) => {
    const sun = h >= 8 && h <= 16 ? Math.sin(((h - 8) / 8) * Math.PI) : 0;
    const solar = (fleetKwp / 1000) * 0.32 * sun * r.float(0.85, 1.05, 2);
    const load =
      1.2 + 0.9 * Math.exp(-((h - 7.5) ** 2) / 3) + 1.4 * Math.exp(-((h - 19) ** 2) / 5) + r.float(-0.1, 0.1, 2);
    return {
      hour: `${String(h).padStart(2, "0")}:00`,
      solar: Math.round(solar * 100) / 100,
      load: Math.round(load * 100) / 100,
    };
  });
}

export function leads(count = 12, seed = 42, now = Date.now()): Lead[] {
  const r = rng(seed + 1);
  return Array.from({ length: count }, (_, i) => {
    const product = r.pick(PRODUCTS);
    const kwp = product === "Heat pump" || product === "Wallbox" ? 0 : r.float(5, 16, 1);
    const value =
      product === "Wallbox"
        ? r.int(1200, 2500)
        : product === "Heat pump"
          ? r.int(18000, 32000)
          : Math.round(
              kwp * r.int(1500, 2100) +
                (product.includes("Battery") ? 7000 : 0) +
                (product.includes("Heat") ? 22000 : 0),
            );
    return {
      id: `L-${1040 + i}`,
      name: `${r.pick(FIRST)} ${r.pick(LAST)}`,
      city: r.pick(CITIES),
      product,
      systemKwp: kwp,
      valueEur: value,
      stage: r.pick(STAGES),
      source: r.pick(SOURCES),
      score: r.int(35, 98),
      createdAt: isoMinusMinutes(now, i * r.int(40, 300) + r.int(5, 30)),
    };
  });
}

export function calls(count = 8, seed = 42, now = Date.now()): Call[] {
  const r = rng(seed + 2);
  const intents: Call["intent"][] = ["Appointment", "Quote request", "Quote request", "Support", "Billing"];
  const langs: Call["language"][] = ["de", "de", "de", "en", "en", "fr", "nl", "pl"];
  return Array.from({ length: count }, (_, i) => {
    const sentiment: Call["sentiment"] = r.next() > 0.85 ? "negative" : r.next() > 0.4 ? "positive" : "neutral";
    return {
      id: `C-${8800 + i}`,
      caller: `${r.pick(FIRST)} ${r.pick(LAST)}`,
      language: r.pick(langs),
      durationSec: r.int(45, 420),
      intent: r.pick(intents),
      sentiment,
      resolved: sentiment !== "negative" && r.next() > 0.15,
      latencyMs: r.int(280, 620),
      startedAt: isoMinusMinutes(now, i * r.int(8, 45) + 2),
    };
  });
}

export function pipelineByStage(all: Lead[]) {
  return STAGES.map((stage) => {
    const inStage = all.filter((l) => l.stage === stage);
    return { stage, count: inStage.length, value: inStage.reduce((s, l) => s + l.valueEur, 0) };
  });
}

export function activity(seed = 42, now = Date.now()): Activity[] {
  const r = rng(seed + 3);
  const items: Omit<Activity, "id" | "at">[] = [
    { kind: "call", text: "Voice agent booked a site visit in Potsdam (German, 2m 14s)" },
    { kind: "agent", text: "Agent extracted lead + sized 7.04 kWp system from call transcript" },
    { kind: "lead", text: "New lead: PV + Battery, Hamburg, est. €24,600" },
    { kind: "install", text: "Installation completed: 11.4 kWp, Leipzig" },
    { kind: "agent", text: "Agent drafted 3 proposals, waiting for human review" },
    { kind: "call", text: "Escalated call to human: billing dispute (negative sentiment)" },
  ];
  let minutes = 1; // accumulate, so the feed is always newest-first
  return items.map((it, i) => {
    const at = isoMinusMinutes(now, minutes);
    minutes += r.int(6, 40);
    return { ...it, id: `A-${i}`, at };
  });
}

export function kpis(energy: MonthlyEnergy[], allLeads: Lead[], seed = 42): Kpi[] {
  const r = rng(seed + 4);
  const produced = energy.reduce((s, m) => s + m.production, 0);
  const open = allLeads.filter((l) => l.stage !== "Won");
  return [
    {
      id: "energy",
      label: "Energy produced (12 mo)",
      value: produced,
      unit: "MWh",
      format: "number",
      delta: r.float(6, 14),
      goodWhen: "up",
      hint: "Across 1,240 monitored installations",
    },
    {
      id: "co2",
      label: "CO₂ avoided",
      value: Math.round(produced * 0.38),
      unit: "t",
      format: "number",
      delta: r.float(6, 14),
      goodWhen: "up",
      hint: "380 g/kWh grid emission factor",
    },
    {
      id: "pipeline",
      label: "Open pipeline",
      value: open.reduce((s, l) => s + l.valueEur, 0),
      format: "currency",
      delta: r.float(-4, 22),
      goodWhen: "up",
      hint: `${open.length} open leads`,
    },
    {
      id: "calls",
      label: "Calls handled by AI",
      value: r.int(1100, 1500),
      format: "number",
      delta: r.float(10, 30),
      goodWhen: "up",
      hint: "Last 30 days, 83% resolved without a human",
    },
    {
      id: "latency",
      label: "Voice response latency",
      value: r.int(380, 460),
      format: "ms",
      delta: -r.float(5, 15),
      goodWhen: "down",
      hint: "Median time to first audio",
    },
    {
      id: "conversion",
      label: "Lead → won",
      value: r.float(19, 27),
      format: "percent",
      delta: r.float(1, 5),
      goodWhen: "up",
      hint: "Rolling 90 days",
    },
  ];
}

export function dashboard(seed = 42, now = Date.now()) {
  const energy = monthlyEnergy(seed);
  const allLeads = leads(24, seed, now);
  return {
    kpis: kpis(energy, allLeads, seed),
    energy,
    hourly: hourlyToday(seed),
    leads: allLeads.slice(0, 8),
    pipeline: pipelineByStage(allLeads),
    calls: calls(6, seed, now),
    activity: activity(seed, now),
    generatedAt: new Date(now).toISOString(),
  };
}
export type DashboardData = ReturnType<typeof dashboard>;
