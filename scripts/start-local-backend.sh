#!/usr/bin/env bash
set -euo pipefail

PULL=0
PORT=8081
HOST="127.0.0.1"
GEN_KEYS=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pull) PULL=1; shift ;;
    --port) PORT="$2"; shift 2 ;;
    --host) HOST="$2"; shift 2 ;;
    --generate-dev-keys) GEN_KEYS=1; shift ;;
    *) echo "Unknown flag: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

if [[ "$PULL" -eq 1 ]]; then
  git pull --ff-only
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "ERROR: Rust cargo not found in PATH." >&2
  exit 1
fi

for env_file in ".env.local" ".env" "frontend/.env.local"; do
  if [[ -f "$env_file" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$env_file"
    set +a
  fi
done

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is required. Set it in .env.local or environment." >&2
  exit 1
fi

if [[ -z "${JWT_PRIVATE_KEY_PEM:-}" && "$GEN_KEYS" -eq 1 ]]; then
  mkdir -p "$REPO_ROOT/.star-local/jwt"
  if [[ ! -f "$REPO_ROOT/.star-local/jwt/private.pem" ]]; then
    openssl genrsa -out "$REPO_ROOT/.star-local/jwt/private.pem" 2048 2>/dev/null
    openssl rsa -in "$REPO_ROOT/.star-local/jwt/private.pem" -pubout -out "$REPO_ROOT/.star-local/jwt/public.pem" 2>/dev/null
  fi
  export JWT_PRIVATE_KEY_PEM="$(cat "$REPO_ROOT/.star-local/jwt/private.pem")"
  export JWT_PUBLIC_KEY_PEM="$(cat "$REPO_ROOT/.star-local/jwt/public.pem")"
fi

export STAR_API_REST_BIND_ADDR="${HOST}:${PORT}"
echo "Starting star-api-rest on http://${STAR_API_REST_BIND_ADDR} ..."
exec cargo run --manifest-path "$REPO_ROOT/Cargo.toml" -p star-api-rest --bin star-api-rest
