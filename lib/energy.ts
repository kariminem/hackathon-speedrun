/**
 * Simple, deterministic PV + battery sizing - good enough for a demo, easy to
 * explain on stage. Pure function: safe on client and server, and a perfect
 * "tool" for an agent to call.
 */

export type Orientation = "south" | "east_west" | "east" | "west" | "north" | "flat" | "unknown";

export type SizingInput = {
  annualConsumptionKwh?: number | null;
  roofAreaM2?: number | null;
  orientation?: Orientation | string | null;
  wantsBattery?: boolean;
  wantsHeatPump?: boolean;
  wantsEvCharger?: boolean;
  electricityPriceEur?: number; // per kWh
  feedInTariffEur?: number; // per kWh
};

export type SizingResult = {
  consumptionKwh: number;
  specificYield: number;
  panels: number;
  panelWatt: number;
  kwp: number;
  annualYieldKwh: number;
  batteryKwh: number;
  selfConsumptionPct: number;
  autarkyPct: number;
  annualSavingsEur: number;
  costEur: number;
  paybackYears: number;
  co2SavedKgPerYear: number;
  roofLimited: boolean;
  assumptions: string[];
};

const YIELD: Record<Orientation, number> = {
  south: 950,
  east_west: 820,
  east: 850,
  west: 850,
  north: 600,
  flat: 900,
  unknown: 900,
};

const PANEL_W = 440;
const PANEL_M2 = 1.95;
const GRID_CO2_KG_PER_KWH = 0.38;

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

export function sizePvSystem(input: SizingInput): SizingResult {
  const assumptions: string[] = [];
  let consumption = input.annualConsumptionKwh ?? 0;
  if (!consumption || consumption < 500) {
    consumption = 4000;
    assumptions.push("Consumption unknown: assumed 4,000 kWh/year (typical 3-4 person household).");
  }
  if (input.wantsHeatPump) {
    consumption += 4000;
    assumptions.push("Heat pump adds ~4,000 kWh/year.");
  }
  if (input.wantsEvCharger) {
    consumption += 2500;
    assumptions.push("EV charging adds ~2,500 kWh/year (~15,000 km).");
  }

  const orientation = (input.orientation && input.orientation in YIELD ? input.orientation : "unknown") as Orientation;
  const specificYield = YIELD[orientation];
  if (orientation === "unknown") assumptions.push("Roof orientation unknown: assumed 900 kWh/kWp.");

  // Size to ~1.6x consumption (good self-consumption + export), limited by roof.
  const targetPanels = Math.ceil((consumption * 1.6 * 1000) / specificYield / PANEL_W);
  let panels = targetPanels;
  let roofLimited = false;
  if (input.roofAreaM2 && input.roofAreaM2 > 0) {
    const maxPanels = Math.floor((input.roofAreaM2 * 0.7) / PANEL_M2);
    if (maxPanels < targetPanels) {
      panels = Math.max(maxPanels, 0);
      roofLimited = true;
      assumptions.push(`Roof limits the system to ${maxPanels} panels (70% usable area).`);
    }
  }
  panels = Math.max(panels, 4);
  const kwp = round((panels * PANEL_W) / 1000, 2);
  const annualYield = kwp * specificYield;

  const batteryKwh = input.wantsBattery ? Math.max(5, Math.round(Math.min(consumption / 1000, kwp) / 2.5) * 2.5) : 0;
  const scRate = batteryKwh ? Math.min(0.8, 0.3 + 0.045 * batteryKwh) : 0.3;
  const selfUsed = Math.min(consumption, annualYield * scRate);
  const exported = Math.max(annualYield - selfUsed, 0);

  const price = input.electricityPriceEur ?? 0.35;
  const feedIn = input.feedInTariffEur ?? 0.079;
  const savings = selfUsed * price + exported * feedIn;
  const cost = 1500 + kwp * 1400 + batteryKwh * 650;
  assumptions.push(`Prices: €${price}/kWh grid, €${feedIn}/kWh feed-in, €1,400/kWp, €650/kWh battery.`);

  return {
    consumptionKwh: round(consumption),
    specificYield,
    panels,
    panelWatt: PANEL_W,
    kwp,
    annualYieldKwh: round(annualYield),
    batteryKwh,
    selfConsumptionPct: round(scRate * 100),
    autarkyPct: round((selfUsed / consumption) * 100),
    annualSavingsEur: round(savings),
    costEur: round(cost, -2),
    paybackYears: round(cost / Math.max(savings, 1), 1),
    co2SavedKgPerYear: round(annualYield * GRID_CO2_KG_PER_KWH),
    roofLimited,
    assumptions,
  };
}
