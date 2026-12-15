# shellcheck shell=bash
# -----------------------------------------------------------------------------
# Project-local Node.js runtime - the Node equivalent of a Python venv.
#
#   source scripts/node-env.sh && ensure_node
#
# Default: uses .node/ inside the project (exact version from .nvmrc), downloading
# it from nodejs.org on first use and verifying its SHA-256 checksum. Nothing is
# installed globally; delete .node/ to remove it.
#
#   USE_SYSTEM_NODE=1 ./setup.sh   -> use the `node` already on your PATH instead
#
# Compatible with macOS's bash 3.2 and BSD tools (no GNU-only flags).
# -----------------------------------------------------------------------------

SPEEDRUN_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SPEEDRUN_NODE_VERSION="$(tr -d ' \nv\r' < "$SPEEDRUN_ROOT/.nvmrc")"
SPEEDRUN_NODE_DIR="$SPEEDRUN_ROOT/.node"

_c_red=$'\033[31m'; _c_grn=$'\033[32m'; _c_ylw=$'\033[33m'; _c_dim=$'\033[2m'; _c_off=$'\033[0m'
say()  { printf '%s\n' "$*"; }
ok()   { printf '%s✓%s %s\n' "$_c_grn" "$_c_off" "$*"; }
warn() { printf '%s!%s %s\n' "$_c_ylw" "$_c_off" "$*" >&2; }
die()  { printf '%s✗ %s%s\n' "$_c_red" "$*" "$_c_off" >&2; return 1; }

speedrun_platform() {
  local os arch
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) die "Unsupported OS '$(uname -s)'. On Windows, use WSL." ; return 1 ;;
  esac
  case "$(uname -m)" in
    arm64|aarch64) arch=arm64 ;;
    x86_64|amd64) arch=x64 ;;
    *) die "Unsupported CPU '$(uname -m)'." ; return 1 ;;
  esac
  # Terminal running under Rosetta on Apple Silicon reports x86_64: use native arm64.
  if [ "$os" = darwin ] && [ "$arch" = x64 ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = "1" ]; then
    arch=arm64
  fi
  printf '%s-%s' "$os" "$arch"
}

_sha256() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'
  else openssl dgst -sha256 "$1" | awk '{print $NF}'
  fi
}

# node_version_ok v22.1.0 -> true if >= 20.9 (Next.js 16 minimum)
node_version_ok() {
  local v="${1#v}" maj min
  maj="${v%%.*}"; v="${v#*.}"; min="${v%%.*}"
  case "$maj$min" in *[!0-9]*|"") return 1 ;; esac
  [ "$maj" -gt 20 ] || { [ "$maj" -eq 20 ] && [ "$min" -ge 9 ]; }
}

speedrun_download_node() {
  local platform name base tmp expected actual
  platform="$(speedrun_platform)" || return 1
  name="node-v${SPEEDRUN_NODE_VERSION}-${platform}"
  base="https://nodejs.org/dist/v${SPEEDRUN_NODE_VERSION}"
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/speedrun-node.XXXXXX")" || return 1

  say "→ Downloading Node v${SPEEDRUN_NODE_VERSION} (${platform}) into .node/ ${_c_dim}(one time, ~30 MB)${_c_off}"
  if ! curl -fL --retry 3 --connect-timeout 15 --progress-bar "${base}/${name}.tar.gz" -o "${tmp}/${name}.tar.gz"; then
    rm -rf "$tmp"; warn "Download failed (offline?)."; return 1
  fi
  if ! curl -fsSL --retry 3 --connect-timeout 15 "${base}/SHASUMS256.txt" -o "${tmp}/SHASUMS256.txt"; then
    rm -rf "$tmp"; warn "Could not fetch checksums."; return 1
  fi
  expected="$(grep " ${name}.tar.gz\$" "${tmp}/SHASUMS256.txt" | awk '{print $1}')"
  actual="$(_sha256 "${tmp}/${name}.tar.gz")"
  if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    rm -rf "$tmp"; die "Checksum mismatch for ${name}.tar.gz - refusing to use it."; return 1
  fi
  tar -xzf "${tmp}/${name}.tar.gz" -C "$tmp" || { rm -rf "$tmp"; die "Could not extract Node."; return 1; }
  rm -rf "$SPEEDRUN_NODE_DIR"
  mv "${tmp}/${name}" "$SPEEDRUN_NODE_DIR"
  rm -rf "$tmp"
  ok "Node $("$SPEEDRUN_NODE_DIR/bin/node" -v) installed in .node/ (checksum verified)"
}

# Puts the right node/npm/npx first on PATH for this shell.
ensure_node() {
  if [ "${USE_SYSTEM_NODE:-0}" = "1" ]; then
    command -v node >/dev/null 2>&1 || { die "USE_SYSTEM_NODE=1 but no 'node' on PATH."; return 1; }
    node_version_ok "$(node -v)" || { die "System Node $(node -v) is too old (need >= 20.9)."; return 1; }
    return 0
  fi

  if [ ! -x "$SPEEDRUN_NODE_DIR/bin/node" ] || [ "$("$SPEEDRUN_NODE_DIR/bin/node" -v 2>/dev/null)" != "v${SPEEDRUN_NODE_VERSION}" ]; then
    if ! speedrun_download_node; then
      if command -v node >/dev/null 2>&1 && node_version_ok "$(node -v)"; then
        warn "Using system Node $(node -v) instead of the pinned v${SPEEDRUN_NODE_VERSION}."
        return 0
      fi
      die "No usable Node.js. Connect to the internet and re-run ./setup.sh, or install Node >= 20.9 (brew install node@22)."
      return 1
    fi
  fi
  PATH="$SPEEDRUN_NODE_DIR/bin:$PATH"
  export PATH
  hash -r 2>/dev/null || true
}
