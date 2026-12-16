import { POLICY, type HandOffReason } from "@/lib/spreeair-policy";
import { letterDistance, soundsLike } from "@/lib/server/sounds-like";
import { resetSimulator, simulatedAirline } from "@/lib/server/spreeair-simulator";
import type { Trip } from "@/lib/trip";

/**
 * The only file that talks to SpreeAir's airline system ("AgentDesk").
 *
 *   1. `realAirline` below: six small functions, one per API call. FILL THESE IN AT 18:00.
 *   2. The rest decides what is allowed (lib/spreeair-policy.ts) and is the same for both airlines.
 *
 * Without SPREEAIR_API_URL in .env.local, lib/server/spreeair-simulator.ts answers instead.
 */
export type Booking = {
  reference: string;
  passenger: string;
  travellers: number;
  destination: string;
  flight: string; // the cancelled one
  departure: string;
  hand_off?: HandOffReason;
  solution?:
    ({ kind: "flight" } & Flight) | { kind: "train"; code: string; euros: number } | { kind: "human"; ticket: string };
};
export type Flight = { number: string; from: string; to: string; departs: string; seats: number };
export type Ticket = { booking: Booking | null; reason: string; urgent: boolean; summary: string };

export type Airline = {
  findByReference(reference: string): Promise<Booking | null>;
  /** To find a caller by name, or with a misheard reference. Return [] if the API cannot list bookings. */
  allBookings(): Promise<Booking[]>;
  flightsTo(booking: Booking): Promise<Flight[]>;
  bookFlight(booking: Booking, flight: Flight): Promise<void>;
  createTrainVoucher(booking: Booking, euros: number): Promise<{ code: string }>;
  createTicket(ticket: Ticket): Promise<{ ticket: string }>;
};

// ---------------------------------------------------------------------------------------------------
// 1. The real airline. The paths and field names are GUESSES until we have the API docs.
// ---------------------------------------------------------------------------------------------------
const API_URL = process.env.SPREEAIR_API_URL?.trim().replace(/\/$/, "");
const API_KEY = process.env.SPREEAIR_API_KEY?.trim();
export const usingRealAirline = Boolean(API_URL);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the shape is unknown until 18:00
async function api(method: string, path: string, body?: unknown): Promise<any> {
  const started = Date.now();
  const res = await fetch(API_URL + path, {
    method,
    headers: {
      accept: "application/json",
      ...(API_KEY ? { authorization: `Bearer ${API_KEY}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6_000), // the caller hears silence while this runs
  });
  const text = await res.text();
  console.log(`[airline] ${method} ${path} ${res.status} ${Date.now() - started}ms ${text.slice(0, 400)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Airline API: HTTP ${res.status}`);
  return text ? JSON.parse(text) : {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toBooking = (b: any): Booking => ({
  reference: b.reference,
  passenger: b.passenger,
  travellers: b.travellers ?? 1,
  destination: b.destination,
  flight: b.flight,
  departure: b.departure,
  hand_off: b.hand_off,
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toFlight = (f: any): Flight => ({
  number: f.number,
  from: f.from,
  to: f.to,
  departs: f.departs,
  seats: f.seats ?? 1,
});

const realAirline: Airline = {
  async findByReference(reference) {
    const b = await api("GET", `/bookings/${encodeURIComponent(reference)}`);
    return b && toBooking(b);
  },
  async allBookings() {
    return ((await api("GET", "/bookings")) ?? []).map(toBooking);
  },
  async flightsTo(booking) {
    return ((await api("GET", `/flights?to=${encodeURIComponent(booking.destination)}`)) ?? []).map(toFlight);
  },
  async bookFlight(booking, flight) {
    await api("POST", `/bookings/${booking.reference}/rebook`, { flight: flight.number });
  },
  async createTrainVoucher(booking, euros) {
    const v = await api("POST", `/bookings/${booking.reference}/vouchers`, { type: "train", amount: euros });
    return { code: v.code };
  },
  async createTicket({ booking, reason, urgent, summary }) {
    const body = { booking: booking?.reference ?? null, reason, priority: urgent ? "high" : "normal", summary };
    return { ticket: (await api("POST", "/tickets", body)).id };
  },
};

const airline = usingRealAirline ? realAirline : simulatedAirline;

/** The bridge calls this when a call starts. It never touches the real airline. */
export const startFreshCall = () => (usingRealAirline ? undefined : resetSimulator());

// ---------------------------------------------------------------------------------------------------
// 2. What the agent can do. Every answer says what to do next, so the agent does not have to guess.
//    `screen` is for the page only. The agent never sees it.
// ---------------------------------------------------------------------------------------------------
const RESOLUTION = { flight: "Rebooked flight", train: "Train voucher", human: "Human escalation" };

function screen(b: Booking, nextStep: string, human?: Trip["human"]) {
  const trip: Trip = {
    reference: b.reference,
    passenger: b.passenger,
    travellers: b.travellers,
    destination: b.destination,
    flight: b.flight,
    departure: b.departure,
    simulated: !usingRealAirline,
    solution: b.solution ?? null,
    human,
  };
  return {
    trip,
    details: {
      passengerName: b.passenger,
      bookingReference: b.reference,
      destination: b.destination,
      resolutionType: b.solution ? RESOLUTION[b.solution.kind] : "Pending",
      nextStepDetails: nextStep,
    },
  };
}

const UNKNOWN_CALLER: Booking = {
  reference: "",
  passenger: "",
  travellers: 1,
  destination: "",
  flight: "",
  departure: "",
};
const clean = (reference: string) => reference.toUpperCase().replace(/[^A-Z0-9]/g, "");
const trainPossible = (b: Booking) => POLICY.trainVouchers && POLICY.trainCities.includes(b.destination);

function otherWays(b: Booking): string {
  return trainPossible(b)
    ? "Offer a train voucher. If the caller agrees, call issue_train_voucher."
    : "A train is not possible either. Explain that, then call hand_off_to_human.";
}

/** Find a booking by reference, by name, or by both if one of them was misheard. */
async function find(query: { reference?: string | null; name?: string | null }) {
  const reference = clean(query.reference ?? "");
  const name = query.name?.trim() ?? "";
  const exact = reference ? await airline.findByReference(reference) : null;
  if (exact)
    return !name || soundsLike(name, exact.passenger) ? { booking: exact } : { problem: "wrong_name" as const };
  if (!name) return { problem: "unknown" as const };
  const sameName = (await airline.allBookings()).filter((b) => soundsLike(name, b.passenger));
  // One or two letters of the reference were misheard, but the name fits.
  const close = reference ? sameName.filter((b) => letterDistance(reference, b.reference) <= 2) : sameName;
  if (close.length > 1) return { problem: "several" as const };
  return close.length ? { booking: close[0], guessed: true } : { problem: "unknown" as const };
}

const NOT_FOUND = {
  unknown: "Ask for the booking reference again, letter by letter, then look it up.",
  wrong_name: "The name does not fit this reference. Ask for both again and have the name spelled.",
  several: "More than one booking has a name that sounds like this. Ask for the booking reference, letter by letter.",
};

export async function lookupPassengerBooking(query: { reference?: string | null; name?: string | null }) {
  const { booking, problem, guessed } = { guessed: false, ...(await find(query)) };
  if (!booking) return { found: false, next: NOT_FOUND[problem] };

  const { hand_off, solution, ...facts } = booking;
  const reason = hand_off && POLICY.handOff[hand_off];
  const next = solution
    ? "This booking already has a solution. Tell the caller, and ask if it still works for them."
    : reason
      ? `You may not rebook this one: ${reason} Say that a colleague takes care of it personally, then call hand_off_to_human.`
      : "Call search_flights now.";
  return {
    found: true,
    ...facts,
    status: "cancelled because of the strike",
    ...(solution ? { solution } : {}),
    ...(guessed ? { check: "Not an exact match. Say the name and the destination, and ask if that is right." } : {}),
    next,
    screen: screen(booking, reason ? "A colleague has to take over" : "Find another way to travel"),
  };
}

/** The booking, or the reason why the agent may not change it. */
async function changeable(reference: string) {
  const booking = await airline.findByReference(clean(reference));
  if (!booking) return { refused: { done: false, next: NOT_FOUND.unknown } };
  if (booking.hand_off)
    return { refused: { done: false, next: `${POLICY.handOff[booking.hand_off]} Call hand_off_to_human.` } };
  return { booking };
}

export async function searchFlights(reference: string) {
  const { booking, refused } = await changeable(reference);
  if (!booking) return refused;
  const flights = POLICY.rebookFlights
    ? (await airline.flightsTo(booking)).filter((f) => f.seats >= booking.travellers).slice(0, 3)
    : [];
  if (!flights.length) return { flights: [], next: `No flight has enough free seats. ${otherWays(booking)}` };
  return {
    flights: flights.map(({ number, from, departs }) => ({ flight_number: number, from, departs })),
    first: flights[0].number,
    ...(trainPossible(booking) ? { also_possible: "a train voucher, if the caller prefers that" } : {}),
    next: "Offer at most two of these. When the caller has clearly chosen one, call rebook_flight.",
  };
}

export async function rebookFlight(reference: string, flightNumber: string) {
  const { booking, refused } = await changeable(reference);
  if (!booking) return refused;
  if (booking.solution?.kind === "train")
    return {
      done: false,
      next: "A train voucher was already issued. Only a colleague can swap it: hand_off_to_human.",
    };
  const flight = POLICY.rebookFlights
    ? (await airline.flightsTo(booking)).find((f) => clean(f.number) === clean(flightNumber))
    : undefined;
  if (!flight || flight.seats < booking.travellers)
    return { done: false, next: "That flight is not available. Call search_flights again." };
  await airline.bookFlight(booking, flight);
  const { number, from, departs } = flight;
  booking.solution = { kind: "flight", ...flight };
  return {
    done: true,
    flight_number: number,
    from,
    to: booking.destination,
    departs,
    next: "Repeat day, time and airport. The booking reference stays the same. Then ask if there is anything else.",
    screen: screen(booking, `${number} from ${from}, ${departs}`),
  };
}

export async function issueTrainVoucher(reference: string) {
  const { booking, refused } = await changeable(reference);
  if (!booking) return refused;
  if (booking.solution?.kind === "train")
    return { done: true, voucher_code: booking.solution.code, next: "It was already issued. Repeat the code." };
  if (!trainPossible(booking))
    return { done: false, next: "No train voucher for this trip. Call hand_off_to_human if no flight works either." };
  const euros = POLICY.trainVoucherEur * booking.travellers;
  const { code } = await airline.createTrainVoucher(booking, euros);
  booking.solution = { kind: "train", code, euros };
  return {
    done: true,
    voucher_code: code,
    worth_eur: euros,
    to: booking.destination,
    valid: "today and tomorrow",
    next: "Say the code slowly and what it is worth. Then ask if there is anything else.",
    screen: screen(booking, `Train to ${booking.destination}, voucher ${code}`),
  };
}

export async function escalateToHuman(t: {
  reference?: string | null;
  name?: string | null;
  reason: string;
  urgent: boolean;
  summary: string;
}) {
  const { booking = null } = await find(t);
  const { ticket } = await airline.createTicket({ booking, reason: t.reason, urgent: t.urgent, summary: t.summary });
  const wait = POLICY.callBack[t.urgent ? "urgent" : "normal"];
  const b: Booking = booking ?? { ...UNKNOWN_CALLER, passenger: t.name ?? "" };
  // A flight or voucher that was already arranged stays valid. The ticket is for whatever else they asked.
  const solution = b.solution ?? { kind: "human", ticket };
  const arranged =
    solution.kind === "flight"
      ? `${solution.number}, ${solution.departs}. `
      : solution.kind === "train"
        ? `Voucher ${solution.code}. `
        : "";
  return {
    done: true,
    ticket,
    callback: wait,
    next: "Say that a colleague has all the details and when they call. The caller does not have to repeat anything.",
    screen: screen({ ...b, solution }, `${arranged}Ticket ${ticket}, a colleague calls back ${wait}`, {
      ticket,
      reason: t.reason,
      summary: t.summary,
      wait,
    }),
  };
}
