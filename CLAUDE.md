# hackathon-speedrun

@AGENTS.md

Starter for a hackathon where the whole build takes under three hours. Optimise for one demo path that
works, then polish. `TOMORROW.md` has the event plan, company notes and links to partner APIs.

## Commands

Use `./run.sh <script>`, never bare `npm` or `node`: the project ships its own Node in `.node/`.
After a change run `./run.sh typecheck`, `./run.sh lint`, and `./run.sh smoke` (needs `./run.sh dev`).

## Where things go

- New agent ability: add one entry to `AGENT_TOOLS` in `lib/server/agent/tools.ts`. The Claude agent, the
  OpenAI agent, `/api/tools` and the Deepslate voice bridge all pick it up.
- New structured output: add one entry to `TASKS` in `lib/tasks.ts`, and a mock in `lib/server/ai/mock.ts`.
- New page: `app/<name>/page.tsx` plus an entry in `lib/nav.ts`.
- Partner API calls: server code only (`app/api/**`, `lib/server/**`).

## Rules

- Every feature must keep working with no API keys. Give each new provider call a mock path.
- Numbers come from code (`lib/energy.ts`), not from the model or hardcoded text.
- Zod schemas sent to a model use `.nullable()`, not `.optional()`, and no min/max/regex.
- Keys never go in `"use client"` files or `NEXT_PUBLIC_*` variables. Never commit `.env.local`.
- `MCP_ALLOWED_TOOLS` is a safety gate: Needle's tools can message real people. Do not set it to `*`,
  and do not enable a tool that sends anything, without asking the user.
- Scripts must run on macOS: bash 3.2, BSD sed, no GNU-only flags.
- Label simulated data as simulated in anything shown to judges.
