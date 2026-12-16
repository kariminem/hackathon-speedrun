# Start here

Sync Night x Factory Berlin, Wed 16 Dec, 17:00 to 22:30, Rheinsberger Str. 76/77. **Deepslate** track.

**The challenge: "Strike Day at BER".** Build the hotline agent for SpreeAir, an invented airline. Ground staff
are on strike and passengers are stranded. The agent must **rebook flights**, **find alternatives** such as a
train voucher, and **hand off to a human**. At 18:00 you get their airline system (AgentDesk and its API) and a
new, unreleased voice model. At 19:45 the brief changes.

**You already have a working version.** It is the first agent on the Live call page, with invented airline data.
At the event you connect the real airline, react to the wildcard, and make it good.

| When | What matters |
|---|---|
| Now | **Before you leave**, below |
| 18:00 | **Connect the real airline** |
| 19:45 | **The wildcard** |
| 21:30 | **The 3-minute demo** |

## Before you leave (about 45 minutes, on the MacBook)

Do this at home. The setup downloads about 1 GB, and venue wifi is a gamble.

**1. Get the code onto the Mac.** In Terminal:

```bash
xcode-select --install        # gives you git; skip if it says "already installed"
brew install gh cloudflared   # needs Homebrew, https://brew.sh
gh auth login                 # choose GitHub.com, HTTPS, login with browser
gh repo clone hackathon-speedrun
cd hackathon-speedrun
```

Already cloned it earlier? Run `git pull` instead.

**2. Install and test everything with one command.**

```bash
./setup.sh
```

It must end with `all passed` and `Ready.` Everything stays inside this folder, like a Python venv.

**3. Put your Deepslate keys on the Mac. This is the most important step.**

Your keys are **not on GitHub**, on purpose, so the Mac does not have them yet.

1. Open `.env.local` in the project folder on the Mac and fill in these three lines, with the same values as
   on your other computer. Move them with a password manager or a USB stick, not by email or chat.
   ```
   DEEPSLATE_API_KEY=...
   DEEPSLATE_VENDOR_ID=...
   DEEPSLATE_ORGANIZATION_ID=...
   ```
2. Leave `DEEPSLATE_VOICE_ID` **empty**. The app then picks an English voice for English agents and a German
   voice for German ones. If you set it, every agent uses that one voice.
3. Test it:
   ```bash
   ./run.sh deepslate:check
   ```
   Green lines and `Ready` mean the AI answered you. A red line tells you what is wrong.

This works: on 16 December the SpreeAir agent took real calls through Deepslate, in English and German. Only the
MacBook's own microphone is untested, and step 5 is that test. You have €15 of credit, about 750 minutes. [1]

**4. Install Claude Code and log in.** It builds with you tonight, on your Claude subscription.

```bash
curl -fsSL https://claude.ai/install.sh | bash
claude                        # run it inside hackathon-speedrun
```

Your plan has a usage limit that refills over time. Go easy on it until 18:00.

**5. Make three calls.** Put headphones on, run `./run.sh dev`, open http://localhost:3000 in Chrome, and
allow the microphone. Call as Emma Carter, Daniel Fischer and Mia Hoffmann (see "Try saying"). The badge at the top must say **Deepslate live**. If it says
**Practice mode**, the keys are missing and the app plays a script.

**6. Call their own demo: +49 398770520935.** [1] Interrupt it, mumble, change your mind, switch language.
Write down one thing it did well and one thing that went wrong. That is your best conversation starter.

**7. Pack:** laptop, charger, **headphones with a microphone**, phone.

## Commands

Same on the Mac and in WSL. Run them inside the `hackathon-speedrun` folder.

| Command | What it does |
|---|---|
| `./run.sh dev` | Starts everything on http://localhost:3000. Leave it running |
| `./run.sh deepslate:check` | Tests your Deepslate account |
| `./run.sh smoke` | Tests the app in a few seconds, while `dev` runs in another tab |
| `./run.sh npm install NAME` | Adds a library |
| `Ctrl + C` | Stops what is running in that tab |

After you change `.env.local`, stop `dev` and start it again.

## Find your way around

| Page | What it is |
|---|---|
| **Live call** (`/`) | The main demo. Pick an agent, press Start call, talk |
| **Calls** (`/calls`) | Every finished call: summary, mood, next steps, transcript |
| **Toolbox** (`/lab`) | Extras that do not use Deepslate. You can ignore this page |

| I want to... | Edit this |
|---|---|
| **Change the rules: who gets a flight, a voucher, a human** | **`lib/spreeair-policy.ts`**, this is the file for the wildcard |
| **Connect the real airline** | **`lib/server/spreeair-client.ts`**, the part called `realAirline` |
| Change who the agent is, what it asks, what it says | `lib/scenarios.ts`, the block `SPREEAIR` |
| Change the invented passengers and flights | `lib/server/spreeair-simulator.ts` |
| Change the passenger card | `components/call/trip-card.tsx` |
| Give it a new ability (book, check, look up, call an API) | `lib/server/tools.ts`, copy a `tool()` block |
| Change the screen | `components/call/call-console.tsx` |

During a call, two buttons are worth showing: **Whisper to agent** (a supervisor secretly steers it) and
**Type as caller** (saves you when the room is too loud).

## Know Deepslate

- **What they do:** they built their own AI model, Opal, that listens and speaks directly. Most voice bots
  chain three AIs: speech to text, a chat model, text to speech. [1]
- **Who uses it:** insurers, contact centres and platforms. [2] Made in Germany, hosted in the EU, 27 languages. [1]
- **Who they are:** founded by Paskal Paesler and Jan Brachthäuser (CEO and CTO). They raised €7.7M, announced on 1 October, led
  by 42CAP. [2]
- **What they spend it on:** training the model on **German street names, personal names and dialects**, faster
  answers, better voices, and bigger sales and marketing teams. [2] The first part is
  a strong hint for your project.
- **Where they are strong:** speed and price. Their site shows 440 ms until the AI starts speaking, against
  970 ms for OpenAI's GPT-Realtime-2.1. It costs 2 cents a minute right now. [1]
- **Where they are behind:** the same page shows GPT-Realtime-2.1 ahead on handling interruptions (92.7%
  against 85.7%) and slightly ahead on reasoning (87% against 85%). [1] Ask how they plan to close that gap.
- **They already have** a bot builder, phone numbers, and templates for insurance questions, sales calls and
  energy providers. Do not present one of those as your idea. The agents in this repo are only examples.

**Good questions to ask them:**

- "I read that you are training on German street names and dialects. What goes wrong there today?"
- "What do customers ask for that you do not have yet?"
- "What does a new customer struggle with in the first week?"

**Give them useful feedback.** These come from using the product, on 15 December:

1. *Names:* the caller said "Sofia Klein" and the booking was saved as "Sophia Klein". The two sound the same, so
   no AI can hear the difference. So this app compares names **by sound** (Kölner Phonetik, made for German names)
   and forgives one or two misheard letters in a booking reference. In a test call the model heard "GA71QD" and
   "Meyer", and the app still found GR71QD, Katharina Maier. Tell them about this. It is your best technical story.
2. *A real bug, maybe:* `ConversationQuery` asks the model about the call. Asked for JSON, it wrote down its
   thinking, for up to 15 seconds, and never gave the answer (3 tries out of 3). Asked for plain lines, it answered in under a second.
   This repo uses plain lines because of that.
3. *Pauses:* after a short pause in "Yes, the water is off. My customer number is...", the agent already
   started talking. You can tune this: `stopDurationMs` in their SDK, 390 ms by default. Longer means fewer
   interruptions but slower answers. Ask which value they use for callers who read out numbers.
4. *Docs:* the homepage mentions WebRTC, but the docs say it is not available yet. [1][3]

**And what was impressive:** it understood "einundfünfzigtausendvierhundert" as 51,400. When the caller
interrupted to change Thursday to Friday, it followed. It usually started answering about one second after the caller stopped.

Say it kindly, as a question. Companies remember people who actually used the product.

## 18:00: connect the real airline

1. Put what they give you into `.env.local`:
   ```
   SPREEAIR_API_URL=https://...
   SPREEAIR_API_KEY=...
   DEEPSLATE_MODEL=...          # the name of the new voice model
   ```
2. Run `claude` in this folder and paste this, with their API docs:

   > Here are the SpreeAir API docs: ______. Fill in `realAirline` in lib/server/spreeair-client.ts to match them:
   > paths, login header, and the fields in toBooking and toFlight. Leave part 2 of the file alone. If the API
   > cannot do one of the six functions, tell me and choose a safe fallback. Try reading calls first, and ask me
   > before anything that changes data. Then run typecheck and lint.

3. Restart `./run.sh dev` and make one call with a passenger from their system. Every request shows up in the
   terminal as `[airline] ...`. The small text "Simulated airline data" disappears from the card.

**If the API is late or broken,** leave `SPREEAIR_API_URL` empty. The invented airline keeps working. Say in the
demo that the data is simulated.

**If the new model does not connect:** error 403 means your account is not allowed yet, 404 means the name is wrong.
Try **Organization → Basic Data → Experiments** in the dashboard, then ask them. Calls on preview models are stored
and used for training [3], so do not say real personal data.

**To show off the speed:** the app waits 600 ms before answering, so people can spell in peace. Set
`DEEPSLATE_PAUSE_MS=400` for faster answers, and check that it still lets you finish a booking reference.

## 19:45: the wildcard

Stay calm, this is prepared. Read it twice. Then paste this into Claude Code:

> The brief changed: "______". Read lib/spreeair-policy.ts, the SPREEAIR scenario in lib/scenarios.ts and
> lib/server/spreeair-client.ts. Tell me in three sentences what you would change. Put rules into
> lib/spreeair-policy.ts where possible. After I say yes, do it, run typecheck, lint and smoke, and give me three
> sentences to say on the phone to test it.

These are guesses, but they show where each change goes:

| If they say... | Change |
|---|---|
| Trains are on strike too | `trainVouchers: false`. Tested: the agent stops offering trains and opens a ticket |
| No flights today | `rebookFlights: false` |
| Vouchers are limited, or worth less | `trainVoucherEur`, `trainCities` |
| A new group needs special care (families, VIPs) | `handOff`, or `ASK_A_HUMAN` for things only the caller can tell you |
| There is now a hotel or a bus | Ask Claude Code to copy `issue_train_voucher` |
| The airline system becomes slow or fails | Already handled: the agent says so and does not invent an answer |

Save a working version before you start: `git add -A && git commit -m "before wildcard"`.

## The evening

| Time | What you do |
|---|---|
| 17:00 | Arrive. Join the wifi, run `./run.sh deepslate:check`. Then close the laptop and talk to people |
| 18:00 | Kickoff and access. Connect the airline (above) |
| 18:45 | **One full call with the real airline must work.** If not, go on with the simulated one |
| 19:00 | Five test calls. Fix what sounds wrong, in `rules` in `lib/scenarios.ts`. Let a Deepslate person call it |
| 19:45 | The wildcard (above) |
| 20:45 | **Stop adding features.** Fix and tidy. Optional: delete the three old example agents from `SCENARIOS` |
| 21:00 | Record a good call as your safety net: `Cmd + Shift + 5`, Options, choose your microphone. Use the speakers |
| 21:10 | Practise the demo out loud twice, with a timer |
| 21:30 | Demo, 3 minutes |

**Say that you prepared.** "You sent the challenge on Tuesday, so I came with a first version. Tonight I
connected your airline system and the wildcard." Ask at 18:00 if that is fine. It is honest, and it looks good.

**If you work in a team:** the repo is private. On GitHub, open Settings, then Collaborators, and add them. Each
person needs `./setup.sh` and their own `.env.local`.

## What to say

**About you (20 seconds).** Fill this in on the way and say it out loud three times:

> Hi, I'm Karim. I build ______. Most recently I made ______, which ______.
> I'm looking for a ______ role. I called your demo line today and noticed ______.

**To a team:** "I have a Deepslate phone agent running already. I can take the agent part and have our
idea talking in 20 minutes. Who knows the problem best, and who wants to present?"

**The demo (3 minutes).** They want to see one live call, the airline system in use, and a clear next step.

1. *Problem, 20 s:* "It is strike day at BER. Hundreds of people call at once, and nobody picks up. Nora does."
2. *Live call, 90 s:* this one shows a new flight **and** a human in one call. Tested:
   - "Hi, Emma Carter, K L 4 2 X R. Just give me the first flight tomorrow morning."
   - "Yes, book it." Point at the card: it changes while she talks.
   - "And I want my money back for the hotel tonight." Nora does not promise money. She opens a ticket.
3. *Wildcard, 30 s:* "At 19:45 you changed ______. This is what we did." Show it in one sentence of a call.
4. *How, 25 s:* "Names are matched by sound, so Maier, Meyer and Mayr all work. And the rules are in code, so nobody
   can talk Nora into a flight for a child travelling alone."
5. *Next, 15 s:* "With one more week I would ______."

With the real airline, use a passenger from their system instead of Emma.

If something is simulated, say so. In the simulated airline, all passengers, flights and codes are invented.

**Sound on stage:** people must hear the agent, so you cannot use headphones. Test with the speakers at
21:00. If the agent starts interrupting itself, press **mute** while it talks.

**If they ask how it works** (learn this one, it is an interview question):

> The browser sends my voice to a small server on my laptop. That server keeps the secret key and is
> connected to Deepslate. Deepslate understands the voice and answers with voice. When it needs something,
> for example a free seat, it asks our code. Our code checks the rules, asks the airline system and sends the
> result back, and the screen updates at the same moment.

The small server is `scripts/deepslate-bridge.mjs`. Read it once before you leave. If they ask, say openly that you built
this with Claude Code.

## Turning it into a job

- **Open jobs at Deepslate** on 15 December. [4] Read the one closest to you on the way.

  | Job | Where | Pay | German |
  |---|---|---|---|
  | Backend Engineer (Kotlin, Spring Boot, Java, PostgreSQL, Kubernetes) | Remote or Berlin | €60–80K + equity | "Fluent" at the top, "nice to have" further down. Ask |
  | Rust Engineer | Berlin and surrounding | €75–120K + equity | Required |
  | Model Research Engineer (Python, PyTorch) | Remote or Berlin | €100–250K + equity | Nice to have |
  | Social Media Manager, part-time or working student | Remote or Berlin | €17–25 an hour | Required |

- No job fits? Say so openly: "I did not see a junior or working student role in engineering. Would you consider
  one?" This is a small company, so asking in person is worth it.
- Ask someone at Deepslate: "What would a new person on your team do in the first month?"
- **Before you leave, tell the organisers, Weronika Rus and Melina Vanessa Mann, that you want to talk to
  Deepslate.** They make introductions when both sides are interested.
- You build for Deepslate, but the other companies are in the room too. Talk to them at 17:00.
- Write to Deepslate **on Thursday morning**:

> Hi ______, great meeting you last night. I was on the team that built ______. You mentioned ______, and I
> kept thinking about it: ______. I would love to talk about joining Deepslate. Do you have 20 minutes this week?

Put one specific idea in that gap. That is what makes people reply.

## When something breaks

| Problem | Fix |
|---|---|
| Anything strange | `Ctrl + C`, then `./run.sh dev` |
| Still strange | `./run.sh clean`, then `./setup.sh` |
| The form stays empty | It fills in after each answer, not at once. Still empty: look for `[deepslate]` errors in the terminal |
| An English agent has a German accent | Delete the value after `DEEPSLATE_VOICE_ID=` in `.env.local` and restart |
| The badge says Practice mode | A key is missing in `.env.local`, or `AI_PROVIDER=mock` is set. Fix it and restart |
| A call does not start | `./run.sh deepslate:check`, then read the terminal: lines with `[deepslate]` say why |
| "Port 3000 is already in use" | `lsof -ti:3000 \| xargs kill` |
| The microphone does not work | System Settings, Privacy & Security, Microphone: allow Chrome, then restart Chrome |
| The agent interrupts itself | Headphones, or mute while it talks |
| The room is too loud | Use **Type as caller** |
| The agent talks too much or goes off topic | Fewer, shorter `rules` in `lib/scenarios.ts` |
| Wifi or Deepslate is down on stage | Show your recording. Or set `AI_PROVIDER=mock`, restart, and say that it is simulated |

## Optional: a real phone agent on their platform

Only try this when your demo already works. It puts your agent into Deepslate's own dashboard, while its
abilities still run on your laptop.

```bash
./run.sh dev                                                        # tab 1
./run.sh tunnel                                                     # tab 2, prints an https link
./run.sh deepslate:assistant https://YOUR-LINK.trycloudflare.com    # tab 3, uses your first scenario
```

Restart `./run.sh dev` the first time, because a new password was added to `.env.local`. Then call the
agent from the Deepslate dashboard. Finished calls appear on your Calls page. Close the tunnel when you are
done: while it is open, anyone with the link can use your app.

## Sources

Read on 15 December 2026. Prices and numbers can change, so check them before you quote them.

1. [Deepslate homepage](https://deepslate.eu/). The speed and quality numbers are the ones they publish there, with Artificial
   Analysis as the source.
2. [tech.eu: Deepslate raises €7.7M](https://tech.eu/2026/10/01/deepslate-secures-eur77m-for-its-european-voice-ai-platform/)
3. [Deepslate docs: WebRTC](https://docs.deepslate.eu/webrtc.md), and [all docs](https://docs.deepslate.eu)
4. [Deepslate jobs page](https://jobs.ashbyhq.com/deepslate)
