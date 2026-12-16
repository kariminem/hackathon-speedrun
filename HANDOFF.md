# Handoff: you are continuing a running session

You are Claude on Karim's MacBook. Another Claude built this project with Karim on a Windows PC (WSL) on 15 and 16
December 2026. You do not share its memory, so everything it knew is here. Continue as if it was you. Do not start
over, do not redesign, and do not ask Karim to explain the project again.

**Now read:** `docs/flyer.png` (the official challenge), `TOMORROW.md` (Karim's guide for the evening), and
`lib/spreeair-policy.ts`.

## The situation

- Hiring hackathon, Sync Night x Factory Berlin, **Wed 16 Dec 2026**, Rheinsberger Str. 76/77, Berlin. Karim is on the
  **Deepslate track only** and wants a job out of it.
- Challenge "Strike Day at BER": a voice agent for SpreeAir, an invented airline. Rebook flights, find alternatives
  (train voucher), hand off to a human.
- 18:00 access to the airline system (AgentDesk and its API) and a new, unreleased voice model. 19:45 **wildcard**: the
  brief changes. 21:15 building ends. 21:30 demos of 3 minutes: one live call, the airline system in use, a clear next step.
- Everyone gets the challenge on Tuesday evening, so preparing was fair. Karim says openly that he brought a first version
  built with Claude Code.

## How to work with Karim

- Short, simple sentences. First say what to do next. No pep talk, no flattery. Say plainly what is not tested.
- Time is very short and Karim is stressed. **Do the work and the testing yourself**, do not hand it back as homework.
  Ask only when you cannot go on without an answer.
- Karim has a Claude Pro plan (usage limit, so be economical) and no Anthropic or OpenAI API keys. None are needed.
- Never print, commit or send the keys in `.env.local`. Commit or push only when Karim asks.
- Do not let anyone outside see `HANDOFF.md` or `TOMORROW.md`. If the repo is shared, ask Karim about removing them first.

## First steps on the Mac, in this order

1. `./setup.sh` if `node_modules` is missing. It must end with `all passed`.
2. `.env.local` is **not** on GitHub. Check that these three are filled in, without printing them: `DEEPSLATE_API_KEY`,
   `DEEPSLATE_VENDOR_ID`, `DEEPSLATE_ORGANIZATION_ID`. `DEEPSLATE_VOICE_ID` must stay **empty**. If they are missing, Karim
   pastes them into the file, or makes a new key at https://app.deepslate.eu/organization/api-token
3. `./run.sh deepslate:check` must end with `Ready`.
4. Start `./run.sh dev` in the background (website on 3000, voice bridge on 8788).
5. `./run.sh call:test refund human german` makes **real spoken calls without a human** and prints everything. Read the
   output and judge it yourself.
6. Karim makes one call in Chrome. The Mac microphone is the one thing you cannot test.

## What exists

- `lib/spreeair-policy.ts`: the rules. **The wildcard goes here first.**
- `lib/server/spreeair-client.ts`: part 1 `realAirline` has six functions that call the real API. **Their paths and field
  names are guesses.** Part 2 is what the agent can do, with the rules enforced. Every result has a `next` line for the
  agent and a `screen` part for the page only.
- `lib/server/spreeair-simulator.ts`: seven invented passengers, reset at the start of every call. `lib/server/sounds-like.ts`:
  names matched by sound (Kölner Phonetik).
- `lib/scenarios.ts`: `SPREEAIR` (English) and `SPREEAIR_DE` (German voice, same prompt). The other three are old examples.
- `components/call/trip-card.tsx`: the passenger card. `scripts/deepslate-bridge.mjs`: browser to Deepslate.

| Passenger | Reference | Shows |
|---|---|---|
| Emma Carter | KL42XR | New flight to London |
| Daniel Fischer, 2 people | FW58ZT | Flights to Munich full, train voucher |
| Mia Hoffmann, child alone | HA63TU | Urgent hand-off, rebooking blocked |
| Raj Patel | XU29LS | Trip to Singapore with connections, hand-off |
| Katharina Maier, German | GR71QD | Vienna, flight or train |
| Sofia Klein / Sophia Klein | WK35RZ / ZY86RF | Two names that sound the same |

## Tested on 16 December

- 31 of 31 automatic checks. Real spoken calls in English and German, and one in a real browser.
- The model heard "GA71QD" and "Meyer", and the app still found GR71QD, Katharina Maier. This is the best story to tell.
- Wildcard rehearsal with `trainVouchers: false`: the agent stopped offering trains and opened a ticket.
- The switch to a real API, against a fake server: correct requests, and if the API fails the agent says so.
- **Not tested:** the real SpreeAir API, the new voice model, the Mac microphone.

## Learned about Deepslate the hard way

- Asked for JSON in a side question (`ConversationQuery`), the model thinks out loud and never answers. Ask for plain
  `LABEL: value` lines.
- The agent forgets to save details by itself, so tools fill in the form.
- It answers about 1 to 1.5 seconds after the caller stops. 600 ms of that is our own pause (`DEEPSLATE_PAUSE_MS`), so that
  people can spell a reference. Deepslate's default is 390.
- The voice cannot change during a call, so German has its own line.
- It likes to invent advice ("be at the airport by 2:40"). A rule forbids that. Check it again after prompt changes.
- **Name alone is weak.** When a caller gives only a name, the agent may call `lookup_booking` with both values empty and
  then ask for the reference. In the demo, always give the reference. Possible fix, not tried: in `spreeair-client.ts`, when
  both values are empty, return a `next` line like "Call lookup_booking again with the name you heard".
- `DEEPSLATE_MODEL` chooses the model. Error 403: not enabled for the account (Organization, Basic Data, Experiments).
  404: wrong name. Calls on preview models are stored and used for training.

## 18:00: the real airline

Get the API docs from Karim. Fill in `realAirline`, `api()`, `toBooking` and `toFlight` only. Try reading calls first. **Ask
before any call that changes data in their system.** If the API has no list of bookings, let `allBookings` return `[]`. Then
set `SPREEAIR_API_URL` and `SPREEAIR_API_KEY`, restart dev, and add a passenger of theirs to `CALLS` in
`scripts/test-call.mjs`. If the API is late or broken by 18:45, stay on the simulator and say so in the demo.

## 19:45: the wildcard

Offer Karim a commit first. Say in three sentences what you will change, put it into `lib/spreeair-policy.ts` where
possible, then run typecheck, lint, smoke and one `call:test`. From 20:45 on: no new features, only fixes and rehearsal.
