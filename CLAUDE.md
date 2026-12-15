# hackathon-speedrun

@AGENTS.md

Live AI phone agents on Deepslate, for a hackathon where the whole build takes under three hours. Optimise for
one call that works from start to finish, then polish. `TOMORROW.md` has the event plan and Deepslate facts.

## Commands

Use `./run.sh <script>`, never bare `npm` or `node`: the project ships its own Node in `.node/`.
After a change run `./run.sh typecheck`, `./run.sh lint`, and `./run.sh smoke` (needs `./run.sh dev`; ask the
user to start it if it is not running). `./run.sh dev` also starts the voice bridge on port 8788; restart it
after editing `scripts/` or `.env.local`.

## Where things go

- New voice agent: add one object to `SCENARIOS` in `lib/scenarios.ts`. The first one is selected by default.
  Its `fields` become the form on screen, and `save_detail` must stay in its `tools`.
- New agent ability: add one `tool()` to `CALL_TOOLS` in `lib/server/tools.ts`, then its name to the
  scenario's `tools`. The live call, `/api/tools` and the Deepslate webhook all use that list.
- Invented data: `lib/demo-data.ts` and `lib/knowledge-base.ts`.
- Call flow: `scripts/deepslate-bridge.mjs` (server) and `components/call/use-call.ts` (browser).
- New page: `app/<name>/page.tsx` plus an entry in `lib/nav.ts`.
- Other people's APIs: server code only (`app/api/**`, `lib/server/**`).

## Rules

- Every scenario needs a `script` and `sampleSummary`, so practice mode works with no keys. In a script,
  `{{tool_name.key}}` is replaced by that tool's real result.
- Deepslate side questions (`ConversationQuery`: the summary, and the form in `scripts/deepslate-bridge.mjs`) must ask
  for plain `LABEL: value` lines. Asked for JSON, the real model thinks out loud and never answers.
- The form does not depend on `save_detail`: the live agent often forgets it, so the bridge asks after each answer.
- Prompts are for speech: one or two short sentences, one question at a time, numbers as words. Prefer few
  short rules. The greeting must say that this is an AI assistant.
- Tools do the checking and the maths and return small JSON. The model never works out numbers itself.
- A tool should answer in well under a second, because the caller hears silence while it runs.
- Tool schemas use `.nullable()`, not `.optional()`, and no min, max or regex.
- Audio is 24 kHz PCM16 mono in both directions. Do not change one side only.
- Keys never go in `"use client"` files or `NEXT_PUBLIC_*` variables. Never commit `.env.local`.
- A tool that contacts real people or spends money needs the user's approval before it is enabled.
- Scripts must run on macOS: bash 3.2, BSD sed, no GNU-only flags.
- Label simulated data as simulated in anything shown to judges. Company names in the demo are invented.
- Deepslate docs: https://docs.deepslate.eu/llms.txt. Read them before using a feature this repo does not use yet.
