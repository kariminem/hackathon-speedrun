import type { CallSummary } from "@/lib/scenarios";

/** One finished call. Live calls, Deepslate phone calls (webhook) and samples all have this shape. */
export type CallRecord = {
  id: string;
  source: "live" | "practice" | "deepslate" | "sample";
  scenario: string; // title
  startedAt: string; // ISO
  durationSec: number;
  transcript: { who: "caller" | "agent" | "note"; text: string }[];
  details: Record<string, string>; // label -> value
  actions: { title: string; name: string; input: unknown; result: unknown }[];
  /** Time from the caller going quiet to the agent starting to answer, one entry per reply. */
  responseMs: number[];
  summary: CallSummary | null;
};

export const SOURCE_LABEL: Record<CallRecord["source"], string> = {
  live: "Live",
  practice: "Practice",
  deepslate: "Deepslate webhook",
  sample: "Sample",
};

const avg = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : null);
export const median = (n: number[]) => {
  if (!n.length) return null;
  const s = [...n].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export const handedOver = (c: CallRecord) => c.actions.some((a) => a.name === "transfer_to_human");

/** Numbers for the tiles on the Calls page. null = not enough data, shown as a dash. */
export function callStats(calls: CallRecord[]) {
  const judged = calls.filter((c) => c.summary && c.summary.resolved !== null);
  return {
    total: calls.length,
    avgDurationSec: avg(calls.map((c) => c.durationSec)),
    // Practice mode answers from a script, so its speed means nothing.
    medianResponseMs: median(calls.filter((c) => c.source === "live").flatMap((c) => c.responseMs)),
    solvedPct: judged.length
      ? (100 * judged.filter((c) => c.summary?.resolved && !handedOver(c)).length) / judged.length
      : null,
  };
}

/** Invented calls, so the Calls page is not empty. Always labelled "Sample" on screen. */
export function sampleCalls(now = Date.now()): CallRecord[] {
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  return [
    {
      id: "sample-1",
      source: "sample",
      scenario: "Insurance claim",
      startedAt: ago(52),
      durationSec: 148,
      transcript: [
        { who: "agent", text: "Hello, this is Mia, the AI assistant at Musterschutz Insurance. What happened?" },
        { who: "caller", text: "Someone broke into my cellar and took my bike." },
        { who: "agent", text: "I'm sorry to hear that. Have you already reported it to the police?" },
        { who: "caller", text: "Yes, this morning. I have the report here." },
        { who: "agent", text: "Good. I have opened a claim. A colleague will call you back by tomorrow evening." },
      ],
      details: { Name: "Anna Weber", "What happened": "Bike stolen from the cellar", When: "Last night" },
      actions: [
        {
          title: "Opened a case",
          name: "create_case",
          input: { type: "claim", priority: "normal" },
          result: { case_number: "4819", callback: "by tomorrow evening" },
        },
      ],
      responseMs: [],
      summary: {
        summary: "A bike was stolen from a locked cellar. The police report exists. A claim was opened.",
        topic: "Theft",
        mood: "negative",
        resolved: true,
        next_steps: ["Ask for the police report number"],
      },
    },
    {
      id: "sample-2",
      source: "sample",
      scenario: "Energy provider (German)",
      startedAt: ago(131),
      durationSec: 96,
      transcript: [
        {
          who: "agent",
          text: "Guten Tag, hier ist Jonas, der KI-Assistent der Stadtwerke Musterstadt. Wie kann ich helfen?",
        },
        {
          who: "caller",
          text: "Meine Rechnung ist doppelt so hoch wie sonst. Ich möchte bitte mit einem Menschen sprechen.",
        },
        { who: "agent", text: "Das verstehe ich. Ich verbinde Sie mit einer Kollegin." },
      ],
      details: { Request: "Rechnung ist zu hoch" },
      actions: [
        {
          title: "Handed over to a person",
          name: "transfer_to_human",
          input: { reason: "Caller asked for a person" },
          result: { status: "simulated" },
        },
      ],
      responseMs: [],
      summary: {
        summary: "The caller says the bill is twice as high as usual and asked for a person. The call was handed over.",
        topic: "High bill",
        mood: "negative",
        resolved: false,
        next_steps: ["Check the last two meter readings"],
      },
    },
    {
      id: "sample-3",
      source: "sample",
      scenario: "Appointment booking",
      startedAt: ago(204),
      durationSec: 71,
      transcript: [
        { who: "agent", text: "Hi, this is Lea, the AI assistant at Musterstadt Garage. What can I do for you?" },
        { who: "caller", text: "I need an inspection, ideally on Friday." },
        { who: "agent", text: "On Friday I have eleven in the morning or three in the afternoon." },
        { who: "caller", text: "Eleven is fine." },
      ],
      details: { Service: "Inspection", Day: "Friday", Time: "11:00" },
      actions: [
        {
          title: "Booked an appointment",
          name: "book_appointment",
          input: { service: "Inspection", day: "friday", time: "11:00" },
          result: { booked: true },
        },
      ],
      responseMs: [],
      summary: {
        summary: "The caller booked a yearly inspection for Friday at eleven.",
        topic: "Inspection",
        mood: "positive",
        resolved: true,
        next_steps: [],
      },
    },
  ];
}
