/**
 * THE FILE TO EDIT TOMORROW.
 *
 * One scenario = one voice agent: who it is, what it may do, and which details it collects.
 * Copy a block, change the words, and it appears on the Live call page. Nothing else to wire up:
 *   - `fields`  become the form that fills itself in during the call
 *   - `tools`   are names from lib/server/tools.ts
 *   - `script`  is only used in practice mode (no Deepslate key)
 *
 * The prompt follows Deepslate's own guide: role, objective, rules, style, tone, knowledge.
 * https://docs.deepslate.eu/prompt-engineering/system-prompt
 */

import { ASK_A_HUMAN, SITUATION } from "@/lib/spreeair-policy";

export type Field = { key: string; label: string };

/** Practice mode: what the caller says, what the agent does, what it answers.
 *  {{tool_name.key}} is replaced by the real result of that tool. */
export type ScriptTurn = {
  user: string;
  tools?: { name: string; input: Record<string, unknown> }[];
  reply: string;
};

/** What the AI writes when a call ends (see SUMMARY_INSTRUCTIONS below). */
export type CallSummary = {
  summary: string;
  topic: string;
  mood: "positive" | "neutral" | "negative" | null; // null = not judged
  resolved: boolean | null;
  next_steps: string[];
};

export type Scenario = {
  id: string;
  title: string;
  description: string;
  company: string; // invented companies only
  agentName: string;
  language: "en" | "de"; // the language it starts in; it follows the caller after that
  role: string;
  objective: string[];
  rules?: string[];
  knowledge?: string;
  greeting: string; // spoken word for word; keep the "AI assistant" part
  fields: Field[];
  tools: string[];
  tryThis: string[];
  script: ScriptTurn[];
  sampleSummary: CallSummary; // practice mode only
};

/** The hackathon challenge. The rules for flights, vouchers and hand-offs are in lib/spreeair-policy.ts. */
const SPREEAIR: Scenario = {
  id: "spreeair",
  title: "SpreeAir strike hotline",
  description: "Finds the booking, then a new flight, a train voucher or a human.",
  company: "SpreeAir",
  agentName: "Nora",
  language: "en",
  role: "You answer the SpreeAir hotline on a strike day in Berlin. Callers are stranded, tired and worried. You get each of them to one clear next step.",
  objective: [
    "Ask for the booking reference and the name. Then call lookup_booking. If the caller has no reference, look up the name alone.",
    "Say the passenger's name and destination back in one short sentence, so the caller knows you found the right trip.",
    "Every tool result has a 'next' line. Do what it says.",
    "Offer a flight first. If no flight fits, or the caller prefers the train, offer the train voucher.",
    "Book a flight or issue a voucher only after the caller clearly said yes to exactly that.",
    "Before you say goodbye, repeat the one thing the caller has to do next.",
  ],
  rules: [
    "Show that you understand in a few words, once. Then solve the problem. Do not keep apologising.",
    "Flight numbers, times, voucher codes and ticket numbers only come from tools. Never make one up.",
    "Do not add advice that no tool gave you, for example when to be at the airport or where to use a voucher.",
    "If the caller is still spelling a reference, wait until you have all six letters and digits.",
    "Say codes slowly, one letter or digit at a time. If a letter is unclear, ask for a word, like K as in kilo.",
    "Some names sound the same, like Maier and Meyer. If you are not sure, ask how it is spelled.",
    "Say flight times the way people speak, like tomorrow at ten past seven in the morning.",
    `Do not decide these yourself, hand them over with hand_off_to_human: ${ASK_A_HUMAN.join("; ")}.`,
  ],
  knowledge: SITUATION.map((line) => `- ${line}`).join("\n"),
  greeting:
    "SpreeAir, hello. This is Nora, an AI assistant. I know about the strike, and I'll help you get moving. What is your booking reference, and your name?",
  fields: [
    { key: "passengerName", label: "Passenger" },
    { key: "bookingReference", label: "Booking reference" },
    { key: "destination", label: "Destination" },
    { key: "resolutionType", label: "Resolution" },
    { key: "nextStepDetails", label: "Next step" },
  ],
  tools: ["lookup_booking", "search_flights", "rebook_flight", "issue_train_voucher", "hand_off_to_human"],
  tryThis: [
    "New flight: Emma Carter, K L 4 2 X R, London",
    "Train voucher: Daniel Fischer, F W 5 8 Z T, two people to Munich",
    "Human: my daughter Mia Hoffmann flies alone, H A 6 3 T U",
    'Same sound: only say "Sofia Klein", there are two',
  ],
  script: [
    {
      user: "Hi, my flight to London was cancelled. I'm Emma Carter, reference K L four two X R.",
      tools: [
        { name: "lookup_booking", input: { booking_reference: "KL42XR", passenger_name: "Emma Carter" } },
        { name: "search_flights", input: { booking_reference: "KL42XR" } },
      ],
      reply:
        "I found you, {{lookup_booking.passenger}}, flying to {{lookup_booking.destination}}. I can get you on a flight tomorrow at ten past seven in the morning, or at twenty to four in the afternoon. Which one is better?",
    },
    {
      user: "The morning one, please.",
      tools: [
        {
          name: "rebook_flight",
          input: { booking_reference: "KL42XR", flight_number: "{{search_flights.first}}" },
        },
      ],
      reply:
        "Done. You are on flight {{rebook_flight.flight_number}} from {{rebook_flight.from}}, tomorrow at ten past seven in the morning. Your booking reference stays the same. Anything else?",
    },
    { user: "No, that's great. Thank you!", reply: "You're welcome, Emma. Have a good flight tomorrow!" },
  ],
  sampleSummary: {
    summary:
      "Emma Carter's flight to London was cancelled because of the strike. She was rebooked to tomorrow morning at 07:10.",
    topic: "Rebooked flight",
    mood: "positive",
    resolved: true,
    next_steps: [],
  },
};

/** The same agent on a German line: a German voice and greeting. Everything else is shared. */
const SPREEAIR_DE: Scenario = {
  ...SPREEAIR,
  id: "spreeair-de",
  title: "SpreeAir in German",
  description: "The same agent with a German voice.",
  language: "de",
  greeting:
    "SpreeAir, guten Tag. Hier ist Nora, ein KI-Assistent. Ich weiß vom Streik und helfe Ihnen weiter. Wie ist Ihre Buchungsnummer, und Ihr Name?",
  tryThis: [
    "Flug oder Zug: Katharina Maier, G R 7 1 Q D, nach Wien",
    "Bahngutschein: Daniel Fischer, F W 5 8 Z T, nach München",
    "Mensch: Meine Tochter Mia Hoffmann fliegt allein, H A 6 3 T U",
    "Switch to English in the middle.",
  ],
  script: [
    {
      user: "Guten Tag, Katharina Maier. Mein Flug nach Wien ist ausgefallen. Die Nummer ist G R sieben eins Q D.",
      tools: [
        { name: "lookup_booking", input: { booking_reference: "GR71QD", passenger_name: "Katharina Meyer" } },
        { name: "search_flights", input: { booking_reference: "GR71QD" } },
      ],
      reply:
        "Ich habe Sie gefunden, Frau Maier. Morgen um fünf nach zwölf gibt es einen Flug ab Berlin. Oder möchten Sie lieber mit dem Zug fahren?",
    },
    {
      user: "Dann lieber den Zug.",
      tools: [{ name: "issue_train_voucher", input: { booking_reference: "GR71QD" } }],
      reply:
        "Gerne. Ihr Gutschein hat den Code {{issue_train_voucher.voucher_code}} und gilt heute und morgen. Kann ich sonst noch etwas tun?",
    },
  ],
  sampleSummary: {
    summary: "Katharina Maier's flight to Vienna was cancelled because of the strike. She chose a train voucher.",
    topic: "Train voucher",
    mood: "positive",
    resolved: true,
    next_steps: [],
  },
};

export const SCENARIOS: Scenario[] = [
  SPREEAIR,
  SPREEAIR_DE,
  {
    id: "insurance",
    title: "Insurance claim",
    description: "Takes a damage report, checks the policy and opens a claim.",
    company: "Musterschutz Insurance",
    agentName: "Mia",
    language: "en",
    role: "You take damage reports on the claims line of Musterschutz Insurance.",
    objective: [
      "Find out what happened, when it happened, and roughly how high the damage is.",
      "Ask for the customer number and check it with lookup_customer. It has four digits.",
      "Answer coverage questions only with facts from lookup_customer or search_knowledge.",
      "When you know what happened and who is calling, open the claim with create_case.",
    ],
    rules: [
      "Never promise that a claim will be paid. A human decides that.",
      "If someone is hurt or in danger, tell the caller to ring one-one-two first.",
    ],
    greeting: "Hello, this is Mia, the AI assistant at Musterschutz Insurance. What happened?",
    fields: [
      { key: "customer_number", label: "Customer number" },
      { key: "name", label: "Name" },
      { key: "incident", label: "What happened" },
      { key: "date", label: "When" },
      { key: "damage", label: "Estimated damage" },
      { key: "callback_number", label: "Callback number" },
    ],
    tools: ["save_detail", "lookup_customer", "search_knowledge", "create_case", "transfer_to_human"],
    tryThis: [
      "A pipe burst in my kitchen last night.",
      "My customer number is four-seven-one-one.",
      "Am I covered for the floor?",
      "Interrupt it while it is talking.",
    ],
    script: [
      {
        user: "Hi, a pipe burst in my kitchen last night and the floor is completely wet.",
        tools: [
          { name: "save_detail", input: { field: "incident", value: "Burst pipe in the kitchen, floor is wet" } },
          { name: "save_detail", input: { field: "date", value: "Last night" } },
        ],
        reply: "Oh no, I'm sorry to hear that. Is the water turned off now? And what is your customer number?",
      },
      {
        user: "Yes, the water is off. My number is four-seven-one-one.",
        tools: [
          { name: "lookup_customer", input: { customer_number: "4711" } },
          { name: "save_detail", input: { field: "customer_number", value: "4711" } },
          { name: "save_detail", input: { field: "name", value: "{{lookup_customer.name}}" } },
        ],
        reply:
          "Thank you, {{lookup_customer.name}}. I can see your home contents policy. Roughly how high is the damage?",
      },
      {
        user: "Maybe three thousand euros. The floor and one cupboard. Can someone call me back quickly?",
        tools: [
          { name: "save_detail", input: { field: "damage", value: "About €3,000 (floor, one cupboard)" } },
          {
            name: "create_case",
            input: {
              type: "claim",
              customer_number: "4711",
              summary: "Burst pipe in the kitchen. Floor and one cupboard damaged, about €3,000. Water is off.",
              priority: "high",
            },
          },
        ],
        reply:
          "I have opened claim number {{create_case.spoken_number}}. A colleague will call you back {{create_case.callback}}. Is there anything else?",
      },
      {
        user: "No, that's everything. Thank you!",
        reply: "You're welcome. Please take a few photos before you clean up. Goodbye!",
      },
    ],
    sampleSummary: {
      summary:
        "Anna Weber reported a burst pipe in the kitchen. The floor and one cupboard are damaged, about €3,000. The water is off. A high-priority claim was opened.",
      topic: "Water damage",
      mood: "neutral",
      resolved: true,
      next_steps: ["Call the customer back", "Ask for photos of the damage"],
    },
  },
  {
    id: "energy",
    title: "Energy provider (German)",
    description: "Takes a meter reading and notices when the number cannot be right.",
    company: "Stadtwerke Musterstadt",
    agentName: "Jonas",
    language: "de",
    role: "You answer the service line of Stadtwerke Musterstadt, a local energy provider.",
    objective: [
      "Help with meter readings, moving house and monthly payments.",
      "Ask for the customer number and check it with lookup_customer. It has four digits.",
      "Save a meter reading with submit_meter_reading. If it is not accepted, explain why and ask the caller to look again.",
      "Answer tariff questions only with facts from search_knowledge.",
    ],
    greeting: "Guten Tag, hier ist Jonas, der KI-Assistent der Stadtwerke Musterstadt. Wie kann ich helfen?",
    fields: [
      { key: "customer_number", label: "Customer number" },
      { key: "name", label: "Name" },
      { key: "request", label: "Request" },
      { key: "meter_reading", label: "Meter reading" },
    ],
    tools: ["save_detail", "lookup_customer", "submit_meter_reading", "search_knowledge", "transfer_to_human"],
    tryThis: [
      "Ich möchte meinen Zählerstand durchgeben.",
      "Meine Kundennummer ist eins-zwei-drei-vier.",
      "Say a reading that is too low, like nineteen thousand.",
      "Switch to English in the middle.",
    ],
    script: [
      {
        user: "Guten Tag, ich möchte meinen Zählerstand durchgeben.",
        tools: [{ name: "save_detail", input: { field: "request", value: "Zählerstand melden" } }],
        reply: "Sehr gerne. Nennen Sie mir bitte zuerst Ihre Kundennummer.",
      },
      {
        user: "Die ist eins-zwei-drei-vier.",
        tools: [
          { name: "lookup_customer", input: { customer_number: "1234" } },
          { name: "save_detail", input: { field: "customer_number", value: "1234" } },
          { name: "save_detail", input: { field: "name", value: "{{lookup_customer.name}}" } },
        ],
        reply: "Danke, {{lookup_customer.name}}. Welchen Stand zeigt Ihr Zähler an?",
      },
      {
        user: "Neunzehntausendvierhundert.",
        tools: [{ name: "submit_meter_reading", input: { customer_number: "1234", reading_kwh: 19400 } }],
        reply: "Hm, das wäre weniger als beim letzten Mal. Können Sie bitte noch einmal nachsehen?",
      },
      {
        user: "Oh, Entschuldigung. Einundfünfzigtausendvierhundert.",
        tools: [
          { name: "submit_meter_reading", input: { customer_number: "1234", reading_kwh: 51400 } },
          { name: "save_detail", input: { field: "meter_reading", value: "51.400 kWh" } },
        ],
        reply: "Perfekt, jetzt passt es. Der Stand ist gespeichert. Kann ich sonst noch etwas für Sie tun?",
      },
    ],
    sampleSummary: {
      summary:
        "Lukas Schmidt gave a meter reading. The first number was lower than the last reading, so the agent asked again. The corrected reading of 51,400 kWh was saved.",
      topic: "Meter reading",
      mood: "positive",
      resolved: true,
      next_steps: [],
    },
  },
  {
    id: "booking",
    title: "Appointment booking",
    description: "Finds a free slot and books it. The easiest one to turn into something else.",
    company: "Musterstadt Garage",
    agentName: "Lea",
    language: "en",
    role: "You answer the phone for Musterstadt Garage, a car workshop.",
    objective: [
      "Find out what the caller needs and which weekday suits them.",
      "Look up free times with check_availability. Offer at most two times at once.",
      "Ask for a name, repeat the day and time, then book it with book_appointment.",
    ],
    rules: ["Never offer a time that check_availability did not return."],
    greeting: "Hi, this is Lea, the AI assistant at Musterstadt Garage. What can I do for you?",
    fields: [
      { key: "name", label: "Name" },
      { key: "service", label: "Service" },
      { key: "day", label: "Day" },
      { key: "time", label: "Time" },
      { key: "callback_number", label: "Callback number" },
    ],
    tools: ["save_detail", "check_availability", "book_appointment", "search_knowledge", "transfer_to_human"],
    tryThis: [
      "I need winter tyres fitted.",
      "Do you have anything on Thursday?",
      "Change your mind about the time.",
      "How much does it cost?",
    ],
    script: [
      {
        user: "Hi, I need my winter tyres fitted. Is Thursday possible?",
        tools: [
          { name: "save_detail", input: { field: "service", value: "Winter tyres" } },
          { name: "check_availability", input: { day: "thursday" } },
        ],
        reply: "Sure. On Thursday I have {{check_availability.offer}}. Which one suits you?",
      },
      {
        user: "The first one please. My name is Sofia Klein.",
        tools: [
          { name: "save_detail", input: { field: "name", value: "Sofia Klein" } },
          {
            name: "book_appointment",
            input: {
              name: "Sofia Klein",
              service: "Winter tyres",
              day: "thursday",
              time: "{{check_availability.first}}",
            },
          },
          { name: "save_detail", input: { field: "day", value: "Thursday" } },
          { name: "save_detail", input: { field: "time", value: "{{check_availability.first}}" } },
        ],
        reply: "Done, {{book_appointment.name}}. Please bring your locking wheel nut key. See you on Thursday!",
      },
    ],
    sampleSummary: {
      summary: "Sofia Klein booked a winter tyre change for Thursday, in the first free slot.",
      topic: "Tyre change",
      mood: "positive",
      resolved: true,
      next_steps: ["Send a reminder the day before"],
    },
  },
];

export const scenarioById = (id?: string | null) => SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];

const SHARED_RULES = [
  "Only talk about topics that fit your job. Steer everything else back politely.",
  "Never invent facts, prices or numbers. Use a tool, or say that you do not know.",
  "If you did not understand something, ask. Repeat numbers back before you use them.",
  "If asked, say openly that you are an AI.",
];

const STYLE = [
  "You are on the phone. Answer in one or two short sentences and ask one question at a time.",
  "No lists, no markdown, no emojis. Write numbers, dates and prices as words.",
  "Say digits of customer, case and phone numbers one by one.",
];

const handOffRule = (tools: string[]) => {
  const tool = tools.find((t) => t.endsWith("_to_human"));
  return tool ? [`Use ${tool} when the caller asks for a person, is very upset, or you failed twice.`] : [];
};

const bullets = (items: string[]) => items.map((i) => `- ${i}`).join("\n");

const saveDetails = (s: Scenario) =>
  `# Saving details\nAs soon as you learn one of these details, call save_detail. Do not mention that you are saving it.\n${bullets(
    s.fields.map((f) => `${f.key}: ${f.label}`),
  )}`;

/** The full system prompt sent to Deepslate. */
export function buildPrompt(s: Scenario, now = new Date()): string {
  const today = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "Europe/Berlin" }).format(now);
  return [
    `# Role\nYour name is ${s.agentName}. ${s.role} Today is ${today}.`,
    `You already greeted the caller with: "${s.greeting}" Do not greet them again.`,
    `# Objective\n${bullets(s.objective)}`,
    ...(s.tools.includes("save_detail") ? [saveDetails(s)] : []),
    `# Rules\n${bullets([...SHARED_RULES, ...handOffRule(s.tools), ...(s.rules ?? [])])}`,
    `# Style\n${bullets(STYLE)}`,
    `# Tone\n- Start in ${s.language === "de" ? "German" : "English"}. If the caller switches language, switch with them.\n- Warm, calm and quick.`,
    ...(s.knowledge ? [`# Knowledge\n${s.knowledge}`] : []),
  ].join("\n\n");
}

/**
 * Asked about the finished call. Deepslate answers it, so no second AI key is needed.
 * Keep it as plain lines: asked for JSON, the real model thought out loud for 15 seconds and never
 * answered. These lines come back in under a second (tested 15 Dec 2026, opal-v2.1).
 */
export const SUMMARY_PROMPT =
  "You write short notes about finished phone calls. Answer at once, without explaining your thinking.";
export const SUMMARY_INSTRUCTIONS = `The call is over. Write a note in English for a human colleague, using only facts from the call. Answer with exactly these five lines and nothing else:
SUMMARY: two short sentences
TOPIC: two or three words
MOOD: positive, neutral or negative
SOLVED: yes or no
NEXT: one short task for the colleague, or none`;

/** Turns those lines into data. Returns null if the answer is unusable. */
export function parseSummary(text: string): CallSummary | null {
  const all = (key: string) =>
    [...text.matchAll(new RegExp(`^[\\s*-]*${key}[\\s*]*:[\\s*]*(.+)$`, "gim"))].map((m) => m[1].trim());
  const one = (key: string) => all(key)[0] ?? "";
  const summary = one("SUMMARY");
  if (!summary) return null;
  const mood = /positive|neutral|negative/i.exec(one("MOOD"))?.[0].toLowerCase() as CallSummary["mood"] | undefined;
  const solved = one("SOLVED");
  return {
    summary,
    topic: one("TOPIC"),
    mood: mood ?? null,
    resolved: /^yes/i.test(solved) ? true : /^no/i.test(solved) ? false : null,
    next_steps: all("NEXT").filter((t) => !/^(none|nothing)\b/i.test(t)),
  };
}
