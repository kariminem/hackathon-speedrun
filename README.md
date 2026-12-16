# hackathon-speedrun

Live AI phone agents on [Deepslate](https://deepslate.eu), in the browser. The agent talks, looks things
up, fills in a form while you speak, and writes a summary when the call ends. Without keys it runs in
practice mode, which plays a script.

The main agent is the **SpreeAir strike hotline** ("Strike Day at BER"): it finds a stranded passenger, rebooks
the flight, issues a train voucher, or hands over to a human. English and German. Without `SPREEAIR_API_URL` it
uses an invented airline.

**Going to the hackathon? Read [TOMORROW.md](TOMORROW.md) first.**

## Quickstart (macOS, Linux, WSL)

```bash
./setup.sh        # installs its own Node + libraries, builds, tests everything
./run.sh dev      # http://localhost:3000
```

You do not need Node installed. `setup.sh` downloads the version in `.nvmrc` into `.node/`, checks its
checksum, and installs the exact library versions from `package-lock.json`. Nothing is installed
globally. To use your own Node (20.9 or newer): `USE_SYSTEM_NODE=1 ./setup.sh`.

For real calls, put `DEEPSLATE_API_KEY`, `DEEPSLATE_VENDOR_ID` and `DEEPSLATE_ORGANIZATION_ID` into
`.env.local` (created for you, never committed), run `./run.sh deepslate:check`, and restart `./run.sh dev`.

## How a call works

```
browser  <->  scripts/deepslate-bridge.mjs  <->  Deepslate
 mic, speaker      holds the secret key           listens, thinks, speaks
                          |
                     /api/tools                   your code: look up, check, book
```

The voice is 24 kHz, 16-bit mono in both directions. The bridge listens on port 8788 and only accepts
pages opened on your own machine, so run the Live call page on localhost.

## Change it

| To change | Edit |
|---|---|
| SpreeAir's rules | `lib/spreeair-policy.ts` |
| The airline system, real and simulated | `lib/server/spreeair-client.ts`, `lib/server/spreeair-simulator.ts` |
| Who the agent is, what it asks, its rules | `lib/scenarios.ts`. One object is one agent |
| What it can do during a call | `lib/server/tools.ts`, then add the name to a scenario's `tools` |
| Invented customers, free times, facts | `lib/demo-data.ts`, `lib/knowledge-base.ts` |
| The call screen | `components/call/` |
| The call log | `lib/calls.ts`, `app/calls/page.tsx`. Saved in `.data/calls.json`, never committed |
| Menu | `lib/nav.ts` |

## Commands

| Command | Purpose |
|---|---|
| `./run.sh dev` | Website on port 3000 and voice bridge on port 8788 |
| `./run.sh deepslate:check` | Tests keys, lists voices, asks one question. Uses a few seconds of credit |
| `./run.sh deepslate:assistant LINK [scenario]` | Publishes a scenario on Deepslate's platform, with webhooks back to this app. `--dry-run` prints it only |
| `./run.sh tunnel` | Public HTTPS link (cloudflared, ngrok, or localtunnel) |
| `./run.sh smoke` | Tests every route of a running app, with full calls in practice mode |
| `./run.sh verify` | Production build plus the same tests, always in practice mode |
| `./run.sh lint`, `typecheck`, `format` | Code checks |
| `./run.sh npm ...`, `npx ...` | npm with the project's Node |

The API routes have no login. While a tunnel is open, anyone with the link can use them, so stop it when
you are done. The Deepslate webhooks are protected by `WEBHOOK_TOKEN`, which `deepslate:assistant` creates.

## API routes

| Route | What it does |
|---|---|
| `GET /api/scenarios` | All agents with their full prompt and tool definitions |
| `GET`, `POST`, `DELETE /api/tools` | List the tools, or run one: `{ name, input }`. `DELETE` resets the simulated airline |
| `GET`, `POST`, `DELETE /api/calls` | The call log. `?samples=1` adds labelled examples, `DELETE ?id=` removes one |
| `POST /api/deepslate/tools` | Tool webhook for agents on Deepslate's platform |
| `POST /api/deepslate/events` | Receives `call_concluded` and adds the call to the log |
| `GET /api/health` | What is configured |
| `POST /api/generate`, `/api/chat`, `/api/audio-transcribe`, `/api/tts` | Optional text AI for the Toolbox page |

```bash
curl localhost:3000/api/tools -H 'content-type: application/json' \
  -d '{"name":"lookup_customer","input":{"customer_number":"4711"}}'
```

## Optional: a text AI

Only the Toolbox page and `/api/generate` use one. Live calls and their summaries need nothing but
Deepslate. `.env.local.example` has a block for Groq (free plan), OpenAI and Claude. `AI_PROVIDER=mock` forces
practice mode everywhere, even with keys.

All customers, companies and prices in this repo are invented.
