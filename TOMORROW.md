# Tomorrow: start here

Sync Night x Factory Berlin, Wed 16 Dec, 17:00 to 22:30, Rheinsberger Str. 76/77.
If you only read one section, read **Tonight**.

## Tonight (about 30 minutes, on the MacBook)

Do this at home. The first setup is a big download (about 1 GB on disk), and venue wifi is a gamble.

**1. Get the code onto the Mac.** In Terminal:

```bash
xcode-select --install        # gives you git; skip if it says "already installed"
brew install gh cloudflared   # needs Homebrew, https://brew.sh
gh auth login                 # choose GitHub.com, HTTPS, login with browser
gh repo clone hackathon-speedrun
cd hackathon-speedrun
```

**2. Install and test everything with one command.**

```bash
./setup.sh
```

It must end with `all passed` and `Ready.` Everything it installs stays inside this folder
(Node in `.node/`, libraries in `node_modules/`), like a Python venv. Safe to run again any time.

**3. Add your API keys.** Open `.env.local` and fill in:

| Key | What it turns on | Get it |
|---|---|---|
| `ANTHROPIC_API_KEY` | Chat, data extraction, the agent | https://platform.claude.com/settings/keys |
| `OPENAI_API_KEY` | Speech-to-text and a natural voice | https://platform.openai.com/api-keys |

Both need a little billing credit. With no keys the app still runs on realistic mock data.

```bash
./run.sh smoke --live         # needs ./run.sh dev running in another tab
```

**4. Click through the app once** (5 minutes): `./run.sh dev`, then http://localhost:3000.
Allow the microphone when asked. On the Voice page, talk to it once. This is the one thing that could
not be tested for you in advance: a real Mac microphone.

**5. Pack:** laptop, charger, **wired or Bluetooth headphones** (voice demos echo without them), phone.

## The commands

Same on the Mac and in WSL. Run them inside the `hackathon-speedrun` folder.

| Command | What it does |
|---|---|
| `./run.sh dev` | Starts the app on http://localhost:3000. Leave it running |
| `./run.sh deepslate` | Second tab: the realtime voice agent |
| `./run.sh tunnel` | Second tab: public HTTPS link, to open the app on a phone |
| `./run.sh smoke` | Checks every route in a few seconds. Run it before you demo |
| `./run.sh npm install NAME` | Adds a library |
| `Ctrl + C` | Stops whatever is running in that tab |

## Find your way around

Four pages. Each one is a demo you can adapt.

| Page | What it shows | Main file |
|---|---|---|
| `/` | Energy dashboard: KPIs, charts, leads | `app/page.tsx` |
| `/chat` | Streaming AI chat with personas | `app/chat/page.tsx` |
| `/voice` | Voice agent, recorder, realtime voice | `components/voice/` |
| `/agent` | Call transcript to finished proposal, and a tool-using agent | `components/agent/` |

| I want to... | Edit this |
|---|---|
| Give the AI a new ability (call an API, look something up) | `lib/server/agent/tools.ts`, copy an existing tool |
| Extract different fields from text | `lib/tasks.ts`, copy `SolarLeadSchema` |
| Change the solar maths or prices | `lib/energy.ts` |
| Change the fake data | `lib/mock-data.ts` |
| Change how the AI talks | Chat: `app/chat/page.tsx`. Voice: `components/voice/voice-agent.tsx` |
| Add a page | `app/NAME/page.tsx`, then one line in `lib/nav.ts` |

A tool you add works in the Claude agent, the OpenAI agent and the Deepslate voice agent at once.

## The three companies

The real challenges are not public, so the ideas below are guesses. Listen first, then pick.

**If you can choose freely, choose Reonic.** The `/agent` page is already most of a Reonic-style demo,
and it works without any key from them. Choose Deepslate if the voice challenge excites you more.

### Reonic: software for solar and heat-pump installers

- **Who they are:** "The AI Operating System for Renewable Installers". More than 4,500 installers use
  it. They announced a Series B of more than €40M on 1 December, for AI that handles more complex tasks and for
  growth in Germany and the UK. [1][2]
- **Do not pitch these, they already have them:** a call agent, lead scoring, electricity-bill reading,
  AI offer text, offers created by chat, competitor-offer comparison. [3]
- **API:** REST and webhooks, docs at https://api.reonic.com/rest/v3/docs. It covers contacts, offers,
  requests, installations, files and more. [4] You need a key from them. Ask how it authenticates.
- **Use from this repo:** `/agent` (workflow tab), `lib/energy.ts`, the dashboard.
- **Ideas:**
  1. *Missing-info chaser:* reads a messy enquiry, spots what blocks a quote, writes the follow-up.
  2. *Quote checker:* compares an offer against the customer's data and flags mistakes before it is sent.
- **Ask them:** "Where do installers still lose the most time between first call and signed offer?"

### Deepslate: realtime voice AI

- **Who they are:** Berlin company building its own speech-to-speech model for European languages, hosted
  in the EU. €7.7M seed in October. Used by insurers, contact centres and platforms. [5] They advertise
  440 ms to first audio. [6]
- **API:** WebSocket with protobuf messages, server-side only. Their docs list browser WebRTC as "not yet
  available". [7][8] **This repo already solves that:** `scripts/deepslate-bridge.mjs` connects
  the browser to them, with tool calls and interruptions.
- **Set up when they give you access** (all three are needed), in `.env.local`:
  ```
  DEEPSLATE_API_KEY=...
  DEEPSLATE_VENDOR_ID=...
  DEEPSLATE_ORGANIZATION_ID=...
  DEEPSLATE_VOICE_ID=...      # ask which voice to use; without it the browser's voice reads the replies
  ```
  Then `./run.sh dev` in one tab, `./run.sh deepslate` in another, and open Voice, then Realtime, then
  Connect. The log must say `LIVE Deepslate`. If it says `MOCK`, a key is missing.
- **Ideas:**
  1. *Phone agent that does something:* it calls a tool mid-conversation and the result appears on screen.
  2. *After-call view:* summary, mood and next steps as soon as the call ends (`call_summary` task).
- **Ask them:** "What breaks first in real calls: names and addresses, interruptions, or slow tools?"

### Needle: finding leads and reaching out to them

- **Who they are:** older articles describe a document-search (RAG) company. Their current GitHub page
  says something else: an "**outbound engine**" that lets an AI agent build lead lists and run outreach
  on LinkedIn, Instagram and email. [9] Ask them to explain it in their own words.
- **API:** an MCP server at `https://needle.app/mcp/v1`. This repo's agent can use it directly:
  ```bash
  curl https://needle.app/mcp/v1/tools      # see the tool names, no login needed
  ```
  ```
  MCP_SERVER_URL=https://needle.app/mcp/v1
  MCP_SERVER_NAME=needle
  MCP_SERVER_TOKEN=sk-ndl-...               # from https://needle.app/settings/api-keys
  MCP_ALLOWED_TOOLS=tool_one,tool_two       # only the ones you want
  ```
  Restart `./run.sh dev` and use `/agent`, Tool-calling tab. It needs `ANTHROPIC_API_KEY`.
- **Careful:** these tools can message **real people**. Allow only search, list and draft tools. Stopping
  for human approval is also a better demo.
- **Ideas:**
  1. *Explain the match:* for each lead, say why it fits, with evidence, and draft one message to approve.
  2. *Reply sorter:* classify replies (interested, later, no) and prepare the next step.
- **Ask them:** "How do you keep AI outreach from feeling like spam?"

## The evening

| Time | What you do |
|---|---|
| 17:00 | Arrive on time. Join wifi, run `./run.sh dev`, leave it open. Then close the laptop and talk to people |
| 18:00 | Listen to the challenges. Write each one down in a single sentence |
| 18:30 | Form a team of 2 to 4. Say what you bring (below) |
| 19:00 | 15 minutes, no code. Agree on **one user, one problem, one screen**. Ask a founder: "Would this be useful?" |
| 19:15 | Split the work. Build the one path you will demo, with fake data |
| 20:15 | **The demo path must work end to end, even if ugly.** If not, cut features |
| 20:45 | Show a founder. Change one thing they say |
| 21:15 | **Stop adding features.** Fix, tidy, use realistic data |
| 21:25 | Record the demo (`Cmd + Shift + 5`), your safety net if something breaks on stage |
| 21:30 | Rehearse out loud twice, with a timer |
| 21:45 | Present |

**Tell people about this starter.** "I brought a template with chat, voice and charts. Tonight we built X
on top." Ask the organisers whether that is fine. It is honest, and being prepared looks good.

## What to say

**Introducing yourself (20 seconds).** Fill this in tonight and say it out loud three times:

> Hi, I'm Karim. I build ______. Most recently I made ______, which ______.
> I'm looking for a ______ role, and I'm curious about ______ at your company.

**Joining a team:** "I have a working app with AI and voice already running. I can take the AI part and
have something on screen in 15 minutes. Who wants the pitch, and who knows the problem best?"

**When the team wants too much:** "Love it. What is the one thing we show in two minutes? Let's park the rest."

**The demo (2 minutes):**

1. *Problem, 15 s:* "Installers lose ______ hours a week on ______." Get the real number from a founder
   during the evening. Never invent one: they know their market.
2. *Live, 75 s:* one person, one story, start to finish. Say what is happening as you click.
3. *How, 15 s:* one sentence. "The AI reads, but plain code does the maths, so the numbers are never invented."
4. *Next, 15 s:* "With one more week we would connect it to your API and test it on 50 real enquiries."

If part of it is fake, say so: "this data is simulated". Founders will ask, and honesty wins.

## Turning it into a job

- Get time with someone who hires. Ask: "What would someone in this role do in their first month?"
- **Before you leave, tell the organisers which companies you liked.** The event makes follow-up
  introductions when interest is mutual, so they need to know.
- Message people **Thursday morning**:

> Hi ______, great meeting you last night. I was on the team that built ______. You mentioned ______, and I
> kept thinking about it: ______. I'd love to talk about joining ______. Are you free for 20 minutes this week?

Put one specific idea in that gap. That is what makes them reply.

## When something breaks

| Problem | Fix |
|---|---|
| Anything strange | `Ctrl + C`, then `./run.sh dev` |
| Still strange | `./run.sh clean`, then `./setup.sh` |
| Port 3000 is in use | `lsof -ti:3000 \| xargs kill` |
| The key is ignored | Restart `./run.sh dev`. Keys are only read at start |
| Microphone does not work | System Settings, Privacy & Security, Microphone, allow your browser, restart it |
| Mic fails on a phone | It needs HTTPS: use `./run.sh tunnel` |
| The voice agent interrupts itself | Use headphones |
| Wifi or the AI is down on stage | Set `AI_PROVIDER=mock` in `.env.local` and restart. It runs offline. Tell people it is simulated |

**Using Claude Code on the Mac?** Run `claude` in this folder. It reads `CLAUDE.md` and knows the project. Try:

> Read TOMORROW.md. Our challenge is: "______". Suggest the smallest demo we can build in 90 minutes
> using what is already in this repo. Then build the first step.

## Sources

Checked on 15 December 2026. Needle's own website could not be reached, so that section relies on their GitHub page.

1. [tech.eu: Reonic raises €40M](https://tech.eu/2026/12/01/ai-operating-system-for-installers-reonic-raises-40m/)
2. [Reonic homepage](https://reonic.com/en-gb/)
3. [Reonic: AI features](https://reonic.com/en-gb/ai-for-renewable-installers/)
4. [Reonic: integrations and API](https://reonic.com/en-gb/product/360h/integrations/)
5. [tech.eu: Deepslate raises €7.7M](https://tech.eu/2026/10/01/deepslate-secures-eur77m-for-its-european-voice-ai-platform/)
6. [Deepslate homepage](https://deepslate.eu/) (their own figure, citing Artificial Analysis)
7. [Deepslate docs: WebSocket](https://docs.deepslate.eu/websocket.md)
8. [Deepslate docs: WebRTC](https://docs.deepslate.eu/webrtc.md)
9. [Needle MCP on GitHub](https://github.com/needle-ai/needle-mcp)
