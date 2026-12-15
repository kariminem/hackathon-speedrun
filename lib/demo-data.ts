/** Invented customers and appointment times. Swap these for real API calls when a partner gives you one. */

export type Customer = {
  number: string;
  name: string;
  city: string;
  products: string[];
  covered?: string[];
  not_covered?: string[];
  deductible_eur?: number;
  last_reading_kwh?: number;
  last_reading_date?: string;
  yearly_use_kwh?: number;
  monthly_payment_eur?: number;
};

export const CUSTOMERS: Customer[] = [
  {
    number: "4711",
    name: "Anna Weber",
    city: "Potsdam",
    products: ["Home contents insurance", "Liability insurance"],
    covered: ["burst pipes", "fire", "burglary", "storm"],
    not_covered: ["flooding from rivers or heavy rain", "damage by own pets"],
    deductible_eur: 150,
  },
  {
    number: "1234",
    name: "Lukas Schmidt",
    city: "Musterstadt",
    products: ["Green electricity tariff"],
    last_reading_kwh: 48_210,
    last_reading_date: "2025-12-31",
    yearly_use_kwh: 3_400,
    monthly_payment_eur: 112,
  },
  {
    number: "2468",
    name: "Sofia Klein",
    city: "Berlin",
    products: ["Car insurance", "Green electricity tariff"],
    covered: ["damage to other cars", "theft", "hail", "broken windscreen"],
    not_covered: ["scratches caused by yourself"],
    deductible_eur: 300,
    last_reading_kwh: 12_080,
    last_reading_date: "2025-12-31",
    yearly_use_kwh: 2_100,
    monthly_payment_eur: 74,
  },
];

export type Slot = { time: string; spoken: string };

/** Free times per weekday. A booked time disappears for two minutes. */
export const SLOTS: Record<string, Slot[]> = {
  monday: [
    { time: "08:00", spoken: "eight in the morning" },
    { time: "13:30", spoken: "half past one" },
  ],
  tuesday: [{ time: "10:00", spoken: "ten in the morning" }],
  wednesday: [],
  thursday: [
    { time: "09:30", spoken: "half past nine in the morning" },
    { time: "14:00", spoken: "two in the afternoon" },
    { time: "16:30", spoken: "half past four" },
  ],
  friday: [
    { time: "11:00", spoken: "eleven in the morning" },
    { time: "15:00", spoken: "three in the afternoon" },
  ],
};
