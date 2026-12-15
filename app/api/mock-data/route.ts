import type { NextRequest } from "next/server";
import { searchKnowledgeBase, KB_DOCS } from "@/lib/knowledge-base";
import { calls, dashboard, hourlyToday, leads, monthlyEnergy, activity } from "@/lib/mock-data";
import { sizePvSystem } from "@/lib/energy";

const TYPES = ["dashboard", "energy", "hourly", "leads", "calls", "activity", "documents", "search", "sizing"] as const;

/**
 * GET /api/mock-data?type=dashboard&seed=42&count=10&delay=0
 *   type     dashboard | energy | hourly | leads | calls | activity | documents | search | sizing
 *   seed     any integer -> different but reproducible data
 *   count    rows for leads / calls
 *   delay    artificial latency in ms (max 5000) to show off loading skeletons
 *   q        query for type=search (knowledge-base keyword search)
 *   kwh, m2, orientation, battery=1, heatpump=1, ev=1   inputs for type=sizing
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const type = (p.get("type") ?? "dashboard") as (typeof TYPES)[number];
  const seed = Number(p.get("seed") ?? 42) || 42;
  const count = Math.min(Math.max(Number(p.get("count") ?? 10) || 10, 1), 200);
  const delay = Math.min(Math.max(Number(p.get("delay") ?? 0) || 0, 0), 5000);
  if (delay) await new Promise((r) => setTimeout(r, delay));

  switch (type) {
    case "dashboard":
      return Response.json(dashboard(seed));
    case "energy":
      return Response.json(monthlyEnergy(seed));
    case "hourly":
      return Response.json(hourlyToday(seed));
    case "leads":
      return Response.json(leads(count, seed));
    case "calls":
      return Response.json(calls(count, seed));
    case "activity":
      return Response.json(activity(seed));
    case "documents":
      return Response.json(KB_DOCS);
    case "search":
      return Response.json(searchKnowledgeBase(p.get("q") ?? "", count));
    case "sizing":
      return Response.json(
        sizePvSystem({
          annualConsumptionKwh: Number(p.get("kwh")) || null,
          roofAreaM2: Number(p.get("m2")) || null,
          orientation: p.get("orientation"),
          wantsBattery: p.get("battery") === "1",
          wantsHeatPump: p.get("heatpump") === "1",
          wantsEvCharger: p.get("ev") === "1",
        }),
      );
    default:
      return Response.json({ error: `Unknown type "${type}"`, types: TYPES }, { status: 400 });
  }
}
