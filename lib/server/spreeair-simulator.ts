import type { Airline, Booking, Flight } from "@/lib/server/spreeair-client";

/**
 * An invented airline system, used until SPREEAIR_API_URL is set. Passengers, flights and codes are made up.
 * Each passenger is one kind of call you can demo.
 */
const BOOKINGS: Booking[] = [
  // A replacement flight is free.
  {
    reference: "KL42XR",
    passenger: "Emma Carter",
    travellers: 1,
    destination: "London",
    flight: "SPR 118",
    departure: "today, 16:20",
  },
  // All flights full, the train is the best option.
  {
    reference: "FW58ZT",
    passenger: "Daniel Fischer",
    travellers: 2,
    destination: "Munich",
    flight: "SPR 204",
    departure: "today, 17:05",
  },
  // Must go to a human.
  {
    reference: "HA63TU",
    passenger: "Mia Hoffmann",
    travellers: 1,
    destination: "Palma",
    flight: "SPR 377",
    departure: "today, 15:40",
    hand_off: "unaccompanied_minor",
  },
  {
    reference: "XU29LS",
    passenger: "Raj Patel",
    travellers: 1,
    destination: "Singapore",
    flight: "SPR 560",
    departure: "today, 18:30",
    hand_off: "complex_trip",
  },
  // German-speaking caller. Could be spelled Meyer, Meier or Mayr. Flight and train are both possible.
  {
    reference: "GR71QD",
    passenger: "Katharina Maier",
    travellers: 1,
    destination: "Vienna",
    flight: "SPR 431",
    departure: "today, 19:10",
  },
  // Two names that sound the same.
  {
    reference: "WK35RZ",
    passenger: "Sofia Klein",
    travellers: 1,
    destination: "Hamburg",
    flight: "SPR 092",
    departure: "today, 17:45",
  },
  {
    reference: "ZY86RF",
    passenger: "Sophia Klein",
    travellers: 1,
    destination: "Stockholm",
    flight: "SPR 655",
    departure: "today, 20:15",
  },
];

const FLIGHTS: Flight[] = [
  { number: "SPR 902", to: "London", from: "Berlin", departs: "tomorrow, 07:10", seats: 3 },
  { number: "SPR 918", to: "London", from: "Berlin", departs: "tomorrow, 15:40", seats: 6 },
  { number: "SPR 814", to: "Munich", from: "Berlin", departs: "tomorrow, 08:30", seats: 0 },
  { number: "SPR 826", to: "Munich", from: "Berlin", departs: "tomorrow, 17:20", seats: 1 },
  { number: "SPR 741", to: "Palma", from: "Berlin", departs: "tomorrow, 11:15", seats: 4 },
  { number: "SPR 633", to: "Vienna", from: "Berlin", departs: "tomorrow, 12:05", seats: 2 },
  { number: "SPR 647", to: "Vienna", from: "Leipzig", departs: "tomorrow, 18:50", seats: 9 },
  { number: "SPR 655", to: "Stockholm", from: "Berlin", departs: "tomorrow, 20:15", seats: 5 },
];

const fresh = () => ({ bookings: structuredClone(BOOKINGS), flights: structuredClone(FLIGHTS), next: 4821 });
// Survives hot reload in dev.
const g = globalThis as unknown as { __spreeair?: ReturnType<typeof fresh> };
const db = () => (g.__spreeair ??= fresh());

/** Every call starts with a clean airline, so you can rehearse the same demo many times. */
export const resetSimulator = () => void (g.__spreeair = fresh());

export const simulatedAirline: Airline = {
  findByReference: async (reference) => structuredClone(db().bookings.find((b) => b.reference === reference) ?? null),
  allBookings: async () => structuredClone(db().bookings),
  flightsTo: async (booking) => structuredClone(db().flights.filter((f) => f.to === booking.destination)),
  async bookFlight(booking, flight) {
    const seat = db().flights.find((f) => f.number === flight.number);
    if (!seat || seat.seats < booking.travellers) throw new Error("The seat is gone");
    seat.seats -= booking.travellers;
    db().bookings.find((b) => b.reference === booking.reference)!.solution = { kind: "flight", ...flight };
  },
  async createTrainVoucher(booking, euros) {
    const code = `BAHN ${db().next++}`;
    db().bookings.find((b) => b.reference === booking.reference)!.solution = { kind: "train", code, euros };
    return { code };
  },
  async createTicket({ booking }) {
    const ticket = `H ${db().next++}`;
    const b = db().bookings.find((x) => x.reference === booking?.reference);
    if (b) b.solution ??= { kind: "human", ticket };
    return { ticket };
  },
};
