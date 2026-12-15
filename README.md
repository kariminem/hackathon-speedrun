# hackathon-speedrun

A Next.js starter for AI demos: streaming chat, voice, tool-calling agents and an energy dashboard.
Every page works with no API keys, on mock data.

**Going to the hackathon? Read [TOMORROW.md](TOMORROW.md) first.**

## Quickstart (macOS, Linux, WSL)

```bash
./setup.sh        # installs its own Node + libraries, builds, tests every route
./run.sh dev      # http://localhost:3000
```

You do not need Node installed. `setup.sh` downloads the version in `.nvmrc` into `.node/`, checks its
checksum, and installs the exact library versions from `package-lock.json`. Nothing is installed
globally. To use your own Node (20.9 or newer): `USE_SYSTEM_NODE=1 ./setup.sh`.

Add keys to `.env.local` (created for you, never committed), then restart `./run.sh dev`.

## Commands

| Command | Purpose |
|---|---|
| `./run.sh dev` | Dev server on port 3000 |
| `./run.sh deepslate` | Realtime voice bridge on port 8788, mock without keys |
| `./run.sh ws:echo` | Echo server on port 8787, to test mic and speaker |
| `./run.sh tunnel` | Public HTTPS URL |
| `./run.sh smoke [--live]` | Test all routes. `--live` also calls your real providers |
| `./run.sh verify` | Production build plus smoke tests |
| `./run.sh lint`, `typecheck`, `format` | Code checks |
| `./run.sh npm ...`, `npx ...` | npm with the project's Node |
| `source scripts/activate` | Put the project's Node on your PATH, like a venv |

## Tunneling

`./run.sh tunnel` uses the first one it finds: cloudflared, ngrok, then localtunnel.

```bash
brew install cloudflared                                        # no account needed
brew install ngrok && ngrok config add-authtoken YOUR_TOKEN     # alternative
```

Phones need the HTTPS link for microphone access. The API routes have no login, so anyone with the
link can spend your API credit. Stop the tunnel when you are done. The Deepslate bridge only
accepts connections from your own machine, so run that demo on localhost.

## API routes

| Route | What it does |
|---|---|
| `POST /api/chat` | Streaming chat. `{ messages, provider?, system?, format?: "ui" \| "text" }` |
| `POST /api/generate` | Structured JSON. `{ task, input }`. `GET` lists the tasks |
| `POST /api/agent` | Tool-calling agent, streamed as one JSON object per line. `{ goal }` |
| `GET`, `POST /api/tools` | List the agent's tools, or run one: `{ name, input }` |
| `POST /api/audio-transcribe` | Speech to text. Multipart `file`, `language?` |
| `POST /api/tts` | Text to speech (needs an OpenAI key) |
| `GET /api/mock-data?type=` | `dashboard`, `energy`, `hourly`, `leads`, `calls`, `activity`, `documents`, `search`, `sizing` |
| `GET /api/health` | Which providers are configured |

```bash
curl -N localhost:3000/api/chat -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"Size solar for 4500 kWh"}],"format":"text"}'

curl localhost:3000/api/generate -H 'content-type: application/json' \
  -d '{"task":"solar_lead","input":"Anna Weber, Potsdam, 45 m2 south roof, 4500 kWh"}'
```

## Components and hooks

| Piece | Location |
|---|---|
| KPI cards, charts with table view, skeletons | `components/dashboard/` |
| Chat messages, composer, `useAiChat` | `components/chat/` |
| Mic button, recorder, voice agent, realtime panel | `components/voice/` |
| `AgentTimeline`, lead workflow, tool agent | `components/agent/` |
| shadcn/ui primitives | `components/ui/` (add more: `./run.sh npx shadcn@latest add NAME`) |
| `useAudioRecorder`, `useSpeechRecognition`, `useSpeak` | `hooks/` |
| `useAgentRun` (multi-step workflow state), `useJson` | `hooks/` |

## Models

Set in `.env.local`. The Claude default is `claude-opus-5-5` with `ANTHROPIC_EFFORT=low`. If replies feel
slow in a voice demo, try `ANTHROPIC_MODEL=claude-haiku-5-5`. `AI_PROVIDER` picks `auto`, `anthropic`,
`openai` or `mock`.
