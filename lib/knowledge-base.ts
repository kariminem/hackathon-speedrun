/**
 * A tiny in-memory "knowledge base" + keyword search. It stands in for a real
 * RAG / connector API (Needle, a vector DB, Confluence...). Swap `searchKnowledgeBase`
 * for a real API call and nothing else has to change.
 *
 * NOTE: sample content for demos only - not regulatory or product advice.
 */

export type KbDoc = {
  id: string;
  title: string;
  source: "Confluence" | "Google Drive" | "Slack" | "Gmail" | "PDF";
  tags: string[];
  content: string;
  updatedAt: string;
};

export const KB_DOCS: KbDoc[] = [
  {
    id: "kb-1",
    title: "Site visit checklist (residential PV)",
    source: "Confluence",
    tags: ["pv", "site visit", "roof", "sop"],
    content:
      "Check roof age and material, measure usable area, note shading from trees and chimneys, photograph the meter cabinet, confirm space for inverter and battery near the main distribution board.",
    updatedAt: "2026-11-28",
  },
  {
    id: "kb-2",
    title: "Panel datasheet - 440 W mono module",
    source: "PDF",
    tags: ["pv", "panel", "datasheet", "specs"],
    content:
      "Rated power 440 W, module area 1.95 m², efficiency 22.5%, 25-year product warranty, 30-year linear performance warranty, max system voltage 1500 V.",
    updatedAt: "2026-10-02",
  },
  {
    id: "kb-3",
    title: "Battery sizing guideline",
    source: "Google Drive",
    tags: ["battery", "storage", "sizing"],
    content:
      "Rule of thumb: 1 kWh of usable battery capacity per 1,000 kWh annual consumption, not exceeding PV size in kWp. Typical residential sizes are 5, 7.5, 10 and 15 kWh.",
    updatedAt: "2026-09-15",
  },
  {
    id: "kb-4",
    title: "Heat pump pre-qualification questions",
    source: "Confluence",
    tags: ["heat pump", "qualification", "sales"],
    content:
      "Ask for heated living area, year of construction, current heating system and annual fuel use, radiator vs floor heating, and whether insulation was renovated.",
    updatedAt: "2026-11-11",
  },
  {
    id: "kb-5",
    title: "Wallbox installation requirements",
    source: "PDF",
    tags: ["ev", "wallbox", "charger", "grid"],
    content:
      "11 kW wallboxes usually require notification to the grid operator; 22 kW usually requires approval. Check cable run length and RCD type before quoting.",
    updatedAt: "2026-08-30",
  },
  {
    id: "kb-6",
    title: "Voice agent escalation policy",
    source: "Slack",
    tags: ["voice", "calls", "escalation", "support"],
    content:
      "Escalate to a human when the caller is upset, mentions a safety issue (smell of burning, water leak near inverter), asks for legal advice, or after two failed intent recognitions.",
    updatedAt: "2026-12-01",
  },
  {
    id: "kb-7",
    title: "Call recording & privacy notice",
    source: "Confluence",
    tags: ["voice", "privacy", "gdpr", "calls"],
    content:
      "The agent must announce that the call is handled by an AI assistant and ask for consent before recording. Transcripts are stored in the EU and deleted after 90 days.",
    updatedAt: "2026-10-20",
  },
  {
    id: "kb-8",
    title: "Quote template - PV + battery",
    source: "Google Drive",
    tags: ["quote", "proposal", "pv", "battery", "template"],
    content:
      "Sections: system overview, yield simulation, self-consumption and autarky, price breakdown (modules, inverter, battery, installation, scaffolding), financing options, next steps.",
    updatedAt: "2026-11-05",
  },
  {
    id: "kb-9",
    title: "Customer email: delayed installation",
    source: "Gmail",
    tags: ["support", "delay", "installation", "email"],
    content:
      "Customer reports installation date moved twice. Root cause: scaffolding partner capacity. Offer priority slot and a goodwill discount on monitoring subscription.",
    updatedAt: "2026-12-09",
  },
  {
    id: "kb-10",
    title: "Shading assessment from satellite imagery",
    source: "Confluence",
    tags: ["roof", "shading", "pv", "remote"],
    content:
      "Use satellite imagery to estimate roof pitch and orientation; flag trees taller than the ridge within 15 m on the south side. Remote assessments convert 2x faster than site-visit-first flows.",
    updatedAt: "2026-07-14",
  },
];

export type KbHit = KbDoc & { score: number; snippet: string };

const tokenize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);

export function searchKnowledgeBase(query: string, k = 3): KbHit[] {
  const terms = tokenize(query);
  if (!terms.length) return [];
  return KB_DOCS.map((doc) => {
    const title = tokenize(doc.title);
    const tags = doc.tags.flatMap(tokenize);
    const body = tokenize(doc.content);
    let score = 0;
    for (const t of terms) {
      if (title.some((w) => w.startsWith(t))) score += 3;
      if (tags.some((w) => w.startsWith(t))) score += 2;
      score += body.filter((w) => w.startsWith(t)).length;
    }
    return { ...doc, score, snippet: doc.content.slice(0, 160) };
  })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
