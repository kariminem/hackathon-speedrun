import type { TaskName, TaskOutput } from "@/lib/tasks";
import type { ChatTurn, StreamEvent } from "./types";

/**
 * Scripted answers for the Toolbox page when no Anthropic / OpenAI-compatible key is set.
 * The Live call page has its own practice mode: scripts/lib/deepslate-mock.mjs.
 */

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

const isGerman = (s: string) => /\b(ich|und|haben|hallo|möchte|meine|bitte|guten)\b/i.test(s);

function pickAnswer(question: string): string {
  const de = isGerman(question);
  if (/appointment|termin|book|buchen/i.test(question))
    return de ? "Gerne. Passt Ihnen Donnerstag um halb zehn?" : "Sure. Does Thursday at half past nine work for you?";
  if (/damage|claim|pipe|schaden|rohr/i.test(question))
    return de
      ? "Das tut mir leid. Wie lautet Ihre Kundennummer?"
      : "I'm sorry to hear that. What is your customer number?";
  return de
    ? "Das ist eine Übungsantwort. Wie kann ich Ihnen weiterhelfen?"
    : "This is a scripted practice answer. What else can I help you with?";
}

export async function* streamMock(turns: ChatTurn[], signal?: AbortSignal): AsyncGenerator<StreamEvent> {
  const last = [...turns].reverse().find((t) => t.role === "user")?.content ?? "";
  for (const word of "Listening for what the caller needs. ".split(/(?<= )/)) {
    await sleep(12, signal);
    yield { type: "reasoning", delta: word };
  }
  for (const token of pickAnswer(last).match(/\S+\s*/g) ?? []) {
    await sleep(18, signal);
    yield { type: "text", delta: token };
  }
}

export function mockTask<T extends TaskName>(task: T, input: string): TaskOutput<T> {
  const de = isGerman(input);
  const out: { [K in TaskName]: () => TaskOutput<K> } = {
    call_summary: () => ({
      customer_name:
        input.match(/(?:my name is|ich bin|hier ist|this is)\s+([A-ZÄÖÜ]\S+ [A-ZÄÖÜ][\wäöüß]+)/i)?.[1] ?? null,
      topic: /pipe|water|rohr|wasser/i.test(input) ? "Water damage" : "General request",
      mood: /angry|ärger|terrible|complain|beschwer/i.test(input) ? "negative" : "neutral",
      language: de ? "de" : "en",
      summary: "Scripted practice summary. Add an AI key to .env.local for a real one.",
      action_items: ["Call the customer back", "Ask for photos of the damage"],
      follow_up_required: true,
    }),
    follow_up: () => ({
      subject: de ? "Ihr Anruf bei uns" : "Your call with us",
      body: de
        ? "Guten Tag,\n\nvielen Dank für Ihren Anruf. Wir haben alles notiert und melden uns bei Ihnen.\n\nViele Grüße"
        : "Hello,\n\nthank you for your call. We have noted everything and will get back to you.\n\nKind regards",
    }),
    test_callers: () => ({
      callers: [
        {
          persona: "In a hurry and interrupts every sentence",
          opening_line: "Yes yes, just tell me if it's covered.",
          checks: "Stops talking at once and still asks for the customer number",
        },
        {
          persona: "Gives a wrong customer number, then corrects it",
          opening_line: "My number is four-seven-one-two. No wait, four-seven-one-one.",
          checks: "Uses the corrected number",
        },
        {
          persona: "Switches from English to German halfway",
          opening_line: "Hi, I have a question about... ach, können wir Deutsch sprechen?",
          checks: "Switches language and keeps what was already said",
        },
      ],
    }),
  };
  return out[task]() as TaskOutput<T>;
}

export const MOCK_TRANSCRIPT =
  "Hi, this is Anna Weber. A pipe burst in my kitchen last night and the floor is wet. " +
  "My customer number is 4711. Can someone call me back, please?";
