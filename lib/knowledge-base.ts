/**
 * What the voice agent may look up during a call: short invented notes plus a keyword search.
 * Add your own notes here, or swap `searchKnowledgeBase` for a real API call.
 * Tags hold German and English words, so both languages find the same note.
 */

export type KbDoc = { id: string; title: string; tags: string[]; content: string };

export const KB_DOCS: KbDoc[] = [
  {
    id: "water-damage",
    title: "Water damage: what is covered",
    tags: ["water", "pipe", "leak", "floor", "wasser", "rohrbruch", "insurance", "coverage"],
    content:
      "Home contents insurance covers belongings damaged by burst pipes. Fixed floors belong to the building insurance unless the tenant installed them. Flooding from rivers or heavy rain needs the extra natural-hazard cover.",
  },
  {
    id: "claim-steps",
    title: "After a damage report",
    tags: ["claim", "photos", "receipt", "schaden", "insurance", "steps"],
    content:
      "Stop the cause first, take photos before cleaning up, keep damaged items until a colleague has decided, and collect receipts. The customer gets a decision by email.",
  },
  {
    id: "deductible",
    title: "What a deductible is",
    tags: ["deductible", "excess", "selbstbeteiligung", "insurance", "cost"],
    content: "The deductible is the part of the damage the customer pays. It is taken once per claim.",
  },
  {
    id: "meter-reading",
    title: "How to read the electricity meter",
    tags: ["meter", "reading", "zähler", "zählerstand", "electricity", "strom"],
    content:
      "Read only the digits before the comma or the red box. A two-tariff meter has two numbers, one for day and one for night. The new number cannot be lower than the last one.",
  },
  {
    id: "moving",
    title: "Moving house",
    tags: ["moving", "umzug", "address", "einzug", "auszug", "contract", "energy"],
    content:
      "Report a move two weeks ahead. Needed: new address, moving date, and the meter reading of the old home on the day of the handover.",
  },
  {
    id: "monthly-payment",
    title: "Changing the monthly payment",
    tags: ["payment", "abschlag", "monthly", "bill", "rechnung", "energy"],
    content:
      "The monthly payment can be changed once a month. It should match the expected yearly use divided by twelve.",
  },
  {
    id: "garage-prices",
    title: "Garage prices",
    tags: ["price", "cost", "tyres", "tires", "reifen", "garage", "service", "inspection"],
    content:
      "Changing four wheels costs forty-nine euros. Storing wheels for one season costs forty-five euros. A yearly inspection starts at one hundred eighty-nine euros. Larger repairs need a quote after a look at the car.",
  },
  {
    id: "garage-hours",
    title: "Garage opening hours",
    tags: ["hours", "open", "öffnungszeiten", "garage", "saturday"],
    content: "Open Monday to Friday, eight in the morning to six in the evening. Closed on Saturday and Sunday.",
  },
];

export type KbHit = { id: string; title: string; content: string; score: number };

const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);

export function searchKnowledgeBase(query: string, k = 2): KbHit[] {
  const terms = tokenize(query);
  return KB_DOCS.map(({ id, title, tags, content }) => {
    const heading = tokenize(title);
    const tagWords = tags.flatMap(tokenize);
    const body = tokenize(content);
    let score = 0;
    for (const t of terms) {
      if (heading.some((w) => w.startsWith(t))) score += 3;
      if (tagWords.some((w) => w.startsWith(t))) score += 2;
      score += body.filter((w) => w.startsWith(t)).length;
    }
    return { id, title, content, score };
  })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
