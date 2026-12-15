# Tomorrow: start here

Sync Night x Factory Berlin, Wed 16 Dec, 17:00 to 22:30, Rheinsberger Str. 76/77.
You are on the **Deepslate** track. Deepslate makes AI that talks on the phone.

This repo is a working AI phone agent. You talk, it answers, it fills in a form, looks things up, and
writes a summary when you hang up. Tomorrow you change **what it is for**. You do not start from zero.

If you only read one section, read **Tonight**.

## Tonight (about an hour, on the MacBook)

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

This works: on 15 December all three agents took real calls through Deepslate, in English and German. Only the
MacBook's own microphone is untested, and step 5 is that test. You have €15 of credit, about 750 minutes. [1]

**4. Install Claude Code and log in.** It builds with you tomorrow, on your Claude subscription.

```bash
curl -fsSL https://claude.ai/install.sh | bash
claude                        # run it inside hackathon-speedrun
```

Your plan has a usage limit that refills over time. Go easy on it tomorrow afternoon.

**5. Make three calls.** Put headphones on, run `./run.sh dev`, open http://localhost:3000 in Chrome, and
allow the microphone. Try each of the three agents. The badge at the top must say **Deepslate live**. If it says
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
| Change who the agent is, what it asks, what it says | **`lib/scenarios.ts`**, start here |
| Give it a new ability (book, check, look up, call an API) | `lib/server/tools.ts`, copy a `tool()` block |
| Change the invented customers and free times | `lib/demo-data.ts` |
| Change the facts it can look up | `lib/knowledge-base.ts` |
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
   no AI can hear the difference. The agent should have asked for the spelling. Ask how they handle that.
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

## From challenge to demo

The challenge is not public, so listen first. Then do this:

**1. Finish this sentence with your team:**
"When ______ calls, the agent ______, and on the screen you see ______."

**2. Give it to Claude Code.** Run `claude` in this folder and paste:

> Read CLAUDE.md, lib/scenarios.ts and lib/server/tools.ts. Our Deepslate challenge is: "______".
> Our idea is: "When ______ calls, the agent ______, and on the screen you see ______."
> Add one new scenario for it as the first in the list, with at most 5 fields, at most 2 new tools
> that use invented data, and a practice script. Then run typecheck, lint and smoke, and fix what fails.

**3. Call it.** Note what it gets wrong, and change the `objective` and `rules` lines. Short rules work
best. Do this five times. A well-behaved agent beats ten features.

**4. Then add one special thing** that makes people look up. Some ideas, all guesses until you hear the challenge:

| Idea | Why it is good | Already in the repo |
|---|---|---|
| The agent gets a German name and address exactly right: code compares the street with a list, and the agent asks for the spelling if nothing or more than one street fits | It is the problem they are spending money on | No. One new tool and a short list of streets. Deepslate does not tell you how sure it is about a word, so your code must decide |
| The agent does real work during the call, and you see it happen | Shows action, not just talk | Yes |
| It notices a wrong number and asks again | A real problem on the phone | Yes, try the energy agent |
| A supervisor whispers to the AI during the call | Easy to understand and nice to watch | Yes |
| An AI that plays difficult callers to test the agent | Every voice company needs testing | Only a start: the `test_callers` task writes the callers |
| A view of all calls: what failed, what to fix | Useful for the manager who buys it | Partly, the Calls page |

## The evening

| Time | What you do |
|---|---|
| 17:00 | Arrive on time. Join the wifi, run `./run.sh deepslate:check`. Then close the laptop and talk to people |
| 18:00 | Listen to the challenge. Write it down in one sentence. Form a team |
| 19:00 | 15 minutes, no code. Finish the sentence above. Ask a Deepslate person: "Would this be useful?" |
| 19:15 | Split up: one on the agent, one on the screen, one on the story |
| 20:15 | **One full call must work, even if it is ugly.** If not, cut features |
| 20:45 | Let a Deepslate person call it. Change one thing they say |
| 21:15 | **Stop adding features.** Fix and tidy |
| 21:25 | Record a good call as your safety net: `Cmd + Shift + 5`, Options, choose your microphone. Use the speakers, so the recording hears the agent |
| 21:30 | Practise out loud twice, with a timer |
| 21:45 | Present |

**Say early that you brought a starter.** "I prepared a template for voice agents. Tonight we built X on
top." Ask the organisers if that is fine. It is honest, and being prepared looks good.

**Teammates need access.** The repo is private: on GitHub, open Settings, then Collaborators, and add
them. Each person needs their own `./setup.sh` and their own `.env.local`.

## What to say

**About you (20 seconds).** Fill this in tonight and say it out loud three times:

> Hi, I'm Karim. I build ______. Most recently I made ______, which ______.
> I'm looking for a ______ role. I called your demo line yesterday and noticed ______.

**To a team:** "I have a Deepslate phone agent running already. I can take the agent part and have our
idea talking in 20 minutes. Who knows the problem best, and who wants to present?"

**The demo (2 minutes):**

1. *Problem, 15 s:* "When ______ calls today, ______ happens." Get a real fact from a Deepslate person
   during the evening. Never invent a number.
2. *Live call, 75 s:* one caller, one story. Stay quiet while the agent talks. Point at the screen when it
   does something.
3. *How, 15 s:* "Deepslate listens and speaks. Our code does the checking, so the AI never makes up a number."
4. *Next, 15 s:* "With one more week we would ______."

If something is simulated, say so. The customers are invented, and the handover to a human is only simulated.

**Sound on stage:** people must hear the agent, so you cannot use headphones. Test with the speakers at
21:15. If the agent starts interrupting itself, press **mute** while it talks.

**If they ask how it works** (learn this one, it is an interview question):

> The browser sends my voice to a small server on my laptop. That server keeps the secret key and is
> connected to Deepslate. Deepslate understands the voice and answers with voice. When it needs something,
> for example a free appointment, it asks our code. Our code does it and sends the result back, and the
> screen updates at the same moment.

The small server is `scripts/deepslate-bridge.mjs`. Read it once tonight. If they ask, say openly that you built
this with Claude Code.

## Turning it into a job

- **Open jobs at Deepslate** on 15 December. [4] Read the one closest to you tonight.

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
