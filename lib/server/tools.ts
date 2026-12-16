import { z } from "zod";
import { CUSTOMERS, SLOTS } from "@/lib/demo-data";
import { searchKnowledgeBase } from "@/lib/knowledge-base";
import {
  escalateToHuman,
  issueTrainVoucher,
  lookupPassengerBooking,
  rebookFlight,
  searchFlights,
} from "@/lib/server/spreeair-client";

/**
 * Everything the voice agent can DO during a call. To add an ability:
 *   1. copy a tool() block and change it (a real API call goes in `run`)
 *   2. add its name to `tools` of a scenario in lib/scenarios.ts
 * The live call and the Deepslate webhook (/api/deepslate/tools) both use this list.
 *
 * Keep inputs simple, return small JSON, and do the thinking here: the agent should report
 * a result ("not accepted, lower than last time"), not work it out itself.
 */

export type CallTool<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string; // shown on screen
  description: string; // the agent reads this: say WHEN to use the tool
  schema: S;
  run: (input: z.infer<S>) => Promise<unknown> | unknown;
};

const tool = <S extends z.ZodObject>(t: CallTool<S>) => t;

// Survives hot reload in dev. Resets when the server restarts.
const g = globalThis as unknown as { __demo?: { nextCase: number; booked: Map<string, number> } };
const demo = (g.__demo ??= { nextCase: 4822, booked: new Map() });
// A booked time is free again after two minutes, so you can rehearse the same demo many times.
const BOOKED_FOR_MS = 2 * 60_000;
const isBooked = (slot: string) => Date.now() - (demo.booked.get(slot) ?? 0) < BOOKED_FOR_MS;

const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const spellOut = (n: string) => [...n].map((d) => DIGITS[Number(d)] ?? d).join("-");
const digitsOnly = (s: string) => s.replace(/\D/g, "");
const findCustomer = (number: string) => CUSTOMERS.find((c) => c.number === digitsOnly(number));
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"] as const;
const freeSlots = (day: string) => (SLOTS[day] ?? []).filter((s) => !isBooked(`${day} ${s.time}`));

/** If the airline system is down or slow, the agent must say so instead of inventing an answer. */
const airline = async <T>(work: Promise<T>) =>
  work.catch((err: unknown) => {
    console.error("[airline]", err);
    return {
      error: "The airline system is not answering.",
      next: "Tell the caller, and try once more. If it fails again, call hand_off_to_human or promise a call back.",
    };
  });
const bookingReference = z.string().describe("Six letters and digits without spaces, for example AB12CD");

export const CALL_TOOLS = [
  tool({
    name: "lookup_booking",
    title: "Found the booking",
    description:
      "Find a stranded passenger. Use it as soon as you have the booking reference or the name. Both together are best.",
    schema: z.object({
      booking_reference: bookingReference.nullable(),
      passenger_name: z.string().nullable().describe("The name as you heard it"),
    }),
    run: ({ booking_reference, passenger_name }) =>
      airline(lookupPassengerBooking({ reference: booking_reference, name: passenger_name })),
  }),
  tool({
    name: "search_flights",
    title: "Searched replacement flights",
    description: "Find replacement flights with enough free seats. This does not book anything.",
    schema: z.object({ booking_reference: bookingReference }),
    run: ({ booking_reference }) => airline(searchFlights(booking_reference)),
  }),
  tool({
    name: "rebook_flight",
    title: "Rebooked the flight",
    description: "Book one of the flights from search_flights. Only after the caller clearly said yes to it.",
    schema: z.object({
      booking_reference: bookingReference,
      flight_number: z.string().describe("Exactly as search_flights returned it"),
    }),
    run: ({ booking_reference, flight_number }) => airline(rebookFlight(booking_reference, flight_number)),
  }),
  tool({
    name: "issue_train_voucher",
    title: "Issued a train voucher",
    description:
      "Give the passenger a train voucher to their destination. Use it when no flight fits or the caller prefers the train, and only after a clear yes.",
    schema: z.object({ booking_reference: bookingReference }),
    run: ({ booking_reference }) => airline(issueTrainVoucher(booking_reference)),
  }),
  tool({
    name: "hand_off_to_human",
    title: "Handed over to a person",
    description: "Open a ticket for a human colleague, who calls the passenger back with all the details.",
    schema: z.object({
      booking_reference: bookingReference.nullable(),
      passenger_name: z.string().nullable().describe("Who the booking is for, as you heard it"),
      reason: z.string().describe("A few words, in English"),
      urgent: z.boolean().describe("true for children, medical needs, or someone stuck at the airport tonight"),
      summary: z.string().describe("Two sentences in English: what happened, what was tried, what the caller needs"),
    }),
    run: ({ booking_reference, passenger_name, ...rest }) =>
      airline(escalateToHuman({ reference: booking_reference, name: passenger_name, ...rest })),
  }),
  tool({
    name: "save_detail",
    title: "Saved a detail",
    description: "Save one detail the caller just told you. Call it again if the caller corrects something.",
    schema: z.object({
      field: z.string().describe("The key of the detail, exactly as listed in your instructions"),
      value: z.string().describe("Short and written for a screen: digits and units, not words"),
    }),
    run: ({ field }) => ({ saved: field }),
  }),
  tool({
    name: "lookup_customer",
    title: "Looked up the customer",
    description:
      "Get the customer's name, contracts and coverage. Use it as soon as you have the four-digit customer number.",
    schema: z.object({ customer_number: z.string().describe("Four digits, for example 1234") }),
    run: ({ customer_number }) => {
      const c = findCustomer(customer_number);
      return c
        ? { found: true, ...c }
        : { found: false, hint: "No such number. Ask the caller to repeat it digit by digit." };
    },
  }),
  tool({
    name: "search_knowledge",
    title: "Searched the knowledge base",
    description: "Look up company rules, prices, coverage and how-to steps. Use it before answering such a question.",
    schema: z.object({ query: z.string().describe("A few keywords, for example 'burst pipe floor'") }),
    run: ({ query }) => {
      const hits = searchKnowledgeBase(query).map(({ title, content }) => ({ title, content }));
      return hits.length ? { results: hits } : { results: [], hint: "Nothing found. Say that you do not know." };
    },
  }),
  tool({
    name: "create_case",
    title: "Opened a case",
    description: "Open a claim or support case for a human colleague. Use it once you know who is calling and why.",
    schema: z.object({
      type: z.enum(["claim", "support", "complaint"]),
      customer_number: z.string().nullable(),
      summary: z.string().describe("One or two sentences for the colleague"),
      priority: z.enum(["normal", "high"]).describe("high if it is urgent or still getting worse"),
    }),
    run: ({ type, priority }) => {
      const number = String(demo.nextCase++);
      return {
        case_number: number,
        spoken_number: spellOut(number),
        type,
        priority,
        callback: priority === "high" ? "within two hours" : "by tomorrow evening",
      };
    },
  }),
  tool({
    name: "submit_meter_reading",
    title: "Checked the meter reading",
    description: "Check and save an electricity meter reading. It tells you if the number cannot be right.",
    schema: z.object({ customer_number: z.string(), reading_kwh: z.number() }),
    run: ({ customer_number, reading_kwh }) => {
      const c = findCustomer(customer_number);
      if (!c?.last_reading_kwh || !c.yearly_use_kwh)
        return { accepted: false, reason: "No electricity contract found for this customer number." };
      const used = Math.round(reading_kwh - c.last_reading_kwh);
      if (used < 0)
        return {
          accepted: false,
          reason: `Lower than the last reading of ${c.last_reading_kwh} kWh. Ask to check again.`,
        };
      if (used > c.yearly_use_kwh * 3)
        return { accepted: false, reason: "Far higher than this customer's normal use. Ask to check again." };
      return {
        accepted: true,
        reading_kwh,
        used_since_last_reading_kwh: used,
        normal_yearly_use_kwh: c.yearly_use_kwh,
      };
    },
  }),
  tool({
    name: "check_availability",
    title: "Checked free times",
    description: "Get the free appointment times on one weekday.",
    schema: z.object({ day: z.enum(WEEKDAYS) }),
    run: ({ day }) => {
      const free = freeSlots(day);
      if (!free.length) {
        const other = WEEKDAYS.filter((d) => freeSlots(d).length);
        return { day, free: [], hint: `Nothing free. Other days with free times: ${other.join(", ") || "none"}.` };
      }
      return {
        day,
        free: free.map((s) => s.time),
        first: free[0].time,
        offer: free
          .slice(0, 2)
          .map((s) => s.spoken)
          .join(" or "),
      };
    },
  }),
  tool({
    name: "book_appointment",
    title: "Booked an appointment",
    description: "Book a time that check_availability returned, after the caller agreed to it.",
    schema: z.object({
      name: z.string(),
      service: z.string(),
      day: z.enum(WEEKDAYS),
      time: z.string().describe("24-hour time such as 14:00"),
    }),
    run: ({ name, service, day, time }) => {
      if (!freeSlots(day).some((s) => s.time === time))
        return { booked: false, reason: "That time is not free. Use check_availability again." };
      demo.booked.set(`${day} ${time}`, Date.now());
      return { booked: true, name, service, day, time };
    },
  }),
  tool({
    name: "transfer_to_human",
    title: "Handed over to a person",
    description: "Hand the call to a human colleague. Tell the caller first. This demo only simulates the transfer.",
    schema: z.object({ reason: z.string(), summary: z.string().describe("What the colleague needs to know") }),
    run: ({ reason }) => ({ status: "simulated", reason, say: "Tell the caller that a colleague will take over now." }),
  }),
];

export const TOOLS_BY_NAME = new Map(CALL_TOOLS.map((t) => [t.name, t as unknown as CallTool]));

/** The tools as JSON Schema, the format Deepslate and other AI APIs expect. */
export const toolDefinitions = (names?: string[]) =>
  CALL_TOOLS.filter((t) => !names || names.includes(t.name)).map((t) => {
    const { $schema: _schema, ...parameters } = z.toJSONSchema(t.schema);
    return { name: t.name, title: t.title, description: t.description, parameters };
  });

/** Check the input, then run the tool. Throws a ZodError on bad input. */
export async function runTool(name: string, input: unknown): Promise<unknown> {
  const t = TOOLS_BY_NAME.get(name);
  if (!t) throw new Error(`Unknown tool: ${name}`);
  return t.run(t.schema.parse(input));
}
