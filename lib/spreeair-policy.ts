/**
 * SpreeAir's rules. THE FILE TO EDIT WHEN THE BRIEF CHANGES (the 19:45 wildcard).
 *
 * POLICY is enforced by code in lib/server/spreeair-client.ts, so the agent cannot talk its way around it.
 * SITUATION is what the agent knows about today. Both are read when a call starts: save, then call again.
 */
export const POLICY = {
  /** false = nobody gets a replacement flight. */
  rebookFlights: true,
  /** false = no train vouchers, for example because the trains are on strike too. */
  trainVouchers: true,
  /** Per traveller. */
  trainVoucherEur: 150,
  /** A voucher only makes sense where a train arrives within a day. */
  trainCities: [
    "Hamburg",
    "Munich",
    "Frankfurt",
    "Cologne",
    "Düsseldorf",
    "Stuttgart",
    "Vienna",
    "Prague",
    "Amsterdam",
  ],
  /** Found on the booking: the agent must hand over and cannot rebook. */
  handOff: {
    unaccompanied_minor: "A child is travelling alone.",
    medical: "The passenger needs medical or mobility assistance.",
    complex_trip: "The trip has connecting flights outside Europe.",
  },
  callBack: { urgent: "within fifteen minutes", normal: "within two hours" },
};

export type HandOffReason = keyof typeof POLICY.handOff;

/** Facts the agent may tell callers. Short sentences, written to be spoken. */
export const SITUATION = [
  "Ground staff at Berlin Brandenburg Airport are on strike today. SpreeAir's flights from Berlin today are cancelled.",
  "A replacement flight costs the passenger nothing extra.",
  ...(POLICY.rebookFlights ? [] : ["There are no replacement flights at the moment."]),
  ...(POLICY.trainVouchers
    ? [`A train voucher is worth up to ${POLICY.trainVoucherEur} euros per person and is valid today and tomorrow.`]
    : ["There are no train vouchers at the moment. Do not offer a train."]),
];

/** A colleague has to decide these. The agent hears them in the call, they are not on the booking. */
export const ASK_A_HUMAN = [
  "a child travelling alone, a medical problem, a wheelchair or any other special assistance",
  "a refund, compensation, hotel costs or a legal question",
  "a caller who asks for a person, or stays very upset",
];
