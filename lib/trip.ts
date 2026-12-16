/** What the passenger card on the Live call page shows. Built in lib/server/spreeair-client.ts. */
export type Trip = {
  reference: string;
  passenger: string;
  travellers: number;
  destination: string;
  flight: string;
  departure: string;
  simulated: boolean;
  solution:
    | { kind: "flight"; number: string; from: string; to: string; departs: string }
    | { kind: "train"; code: string; euros: number }
    | { kind: "human"; ticket: string }
    | null;
  human?: { ticket: string; reason: string; summary: string; wait: string };
};
