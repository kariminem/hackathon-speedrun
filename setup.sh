#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# One-command setup for macOS (Apple Silicon or Intel) and Linux / WSL.
#
#   ./setup.sh                 install everything + build + smoke-test all routes
#   ./setup.sh --skip-verify   install only (faster)
#   USE_SYSTEM_NODE=1 ./setup.sh   use your own Node >= 20.9 instead of .node/
#
# Safe to re-run any time (e.g. after `git pull`).
# -----------------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=scripts/node-env.sh
source scripts/node-env.sh

say ""
say "⚡ hackathon-speedrun setup  ${_c_dim}($(uname -s) $(uname -m))${_c_off}"
say ""

ensure_node
ok "node $(node -v) · npm $(npm -v) · $(command -v node)"

say "→ Installing dependencies from package-lock.json (exact versions)…"
if ! npm ci --no-audit --no-fund --loglevel=error; then
  warn "npm ci failed - retrying with a fresh npm install."
  rm -rf node_modules
  npm install --no-audit --no-fund --loglevel=error
fi

# Native binaries (Next.js SWC, Tailwind oxide, lightningcss) must match THIS machine.
if ! node scripts/check-native.mjs; then
  warn "Native packages missing for this platform - reinstalling."
  rm -rf node_modules
  npm install --no-audit --no-fund --loglevel=error
  node scripts/check-native.mjs
fi
ok "dependencies installed"

if [ ! -f .env.local ]; then
  cp .env.local.example .env.local
  ok "created .env.local from .env.local.example (add your API keys there - optional)"
else
  ok ".env.local already exists (left untouched)"
fi

chmod +x setup.sh run.sh scripts/*.sh 2>/dev/null || true

if [ "${1:-}" != "--skip-verify" ]; then
  say "→ Verifying: production build, every route, and a full practice call…"
  npm run verify --silent
fi

say ""
say "${_c_grn}Ready.${_c_off} Next steps:"
say "  ./run.sh dev            → http://localhost:3000"
say "  ./run.sh deepslate:check → test your Deepslate key (after editing .env.local)"
say "  ./run.sh tunnel         → public HTTPS link, so Deepslate can reach this app"
say "  ./run.sh help           → everything else"
say ""
