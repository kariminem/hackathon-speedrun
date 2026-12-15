#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Run anything with the project's own Node (like `venv/bin/python`).
#
#   ./run.sh                  same as ./run.sh dev
#   ./run.sh dev              Next.js dev server on :3000
#   ./run.sh build | start | verify | smoke | lint | typecheck | format | tunnel | ws:echo
#   ./run.sh smoke --live     smoke-test real providers (uses your API keys)
#   ./run.sh npm install some-package
#   ./run.sh npx shadcn@latest add accordion
#   ./run.sh node -v
# -----------------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=scripts/node-env.sh
source scripts/node-env.sh
ensure_node

cmd="${1:-dev}"
[ $# -gt 0 ] && shift

if [ "$cmd" = "help" ] || [ "$cmd" = "-h" ] || [ "$cmd" = "--help" ]; then
  sed -n '3,11p' "$0" | sed 's/^# \{0,1\}//'
  say ""
  say "npm scripts:"
  node -e 'const s=require("./package.json").scripts;for(const k in s)console.log("  "+k.padEnd(14)+s[k])'
  exit 0
fi

if [ ! -d node_modules ]; then
  warn "node_modules missing - running ./setup.sh --skip-verify first."
  ./setup.sh --skip-verify
fi

case "$cmd" in
  node|npm|npx) exec "$cmd" "$@" ;;
  *)
    if [ $# -gt 0 ]; then exec npm run "$cmd" -- "$@"; else exec npm run "$cmd"; fi
    ;;
esac
