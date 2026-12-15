#!/usr/bin/env bash
# Public HTTPS URL for your local server - for phones, judges, webhooks, and mic access
# (browsers only allow the microphone on HTTPS or localhost).
#
#   ./run.sh tunnel          # tunnels http://localhost:3000
#   ./run.sh tunnel 3123     # another port
#
# Tries: cloudflared (no account needed) -> ngrok (needs free authtoken) -> localtunnel (npx).
set -euo pipefail
PORT="${1:-${PORT:-3000}}"

if ! curl -s -o /dev/null "http://localhost:${PORT}" 2>/dev/null; then
  echo "! Nothing answering on http://localhost:${PORT} yet - start it in another terminal: ./run.sh dev"
fi

if command -v cloudflared >/dev/null 2>&1; then
  echo "→ cloudflared quick tunnel for http://localhost:${PORT} (look for the https://*.trycloudflare.com URL)"
  exec cloudflared tunnel --no-autoupdate --url "http://localhost:${PORT}"
elif command -v ngrok >/dev/null 2>&1; then
  echo "→ ngrok tunnel for http://localhost:${PORT}"
  exec ngrok http "${PORT}"
else
  cat <<EOF
No tunnel binary found. Best option on macOS (free, no account):
    brew install cloudflared
Or ngrok (free account + authtoken):
    brew install ngrok && ngrok config add-authtoken <YOUR_TOKEN>

Falling back to localtunnel via npx (visitors may see a one-time click-through page)…
EOF
  exec npx --yes localtunnel --port "${PORT}"
fi
