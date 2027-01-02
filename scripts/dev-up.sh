#!/usr/bin/env bash
# Official local development bootstrap: one command, local only.
#   scripts/dev-up.sh            infra + migrate + seed + api + worker + web
#   scripts/dev-up.sh --check    preflight only, starts nothing
#   scripts/dev-up.sh --seed     infra + migrate + seed, then exit
# Never points at production: DATABASE_URL must be loopback or it refuses.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
MODE="${1:-up}"
PGPORT="${PGPORT:-55432}"
REDISPORT="${REDISPORT:-56379}"
APIPORT="${APIPORT:-18080}"
WEBPORT="${WEBPORT:-15173}"
STATE="${DEV_STATE_DIR:-/tmp/almeaa-dev}"
mkdir -p "$STATE" "$ROOT/.local-media"

fail() { echo "[dev-up] ERROR: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || fail "missing tool: $1 ($2)"; }

need go "install Go 1.27+"
need node "install Node 22+"
need npm "install Node 22+"
GO_VER="$(go version | sed -E 's/.*go([0-9]+\.[0-9]+).*/\1/')"
echo "[dev-up] go $GO_VER node $(node -v)"

export APP_ENV=development
export HTTP_ADDR="127.0.0.1:$APIPORT"
export DATABASE_URL="postgres://almeaa:almeaa@127.0.0.1:${PGPORT}/almeaa?sslmode=disable"
export REDIS_URL="redis://127.0.0.1:${REDISPORT}/0"
export WEB_ORIGIN="http://127.0.0.1:${WEBPORT}"
export CLASSROOM_PIN_SECRET="${CLASSROOM_PIN_SECRET:-local-dev-only-pin-secret}"
export AUTH_OTP_PEPPER="${AUTH_OTP_PEPPER:-local-dev-only-otp-pepper-32-chars-min}"
export MEDIA_STORAGE_PROVIDER=local
export MEDIA_LOCAL_DIR="$ROOT/.local-media"
export MEDIA_LOCAL_BASE_URL="http://127.0.0.1:${APIPORT}"
export DEV_AUTH_ENABLED=true
export MEDIA_LOCAL_SECRET="${MEDIA_LOCAL_SECRET:-local-dev-only-media-secret}"
export ALLOW_SEED=true
export FORMULA_APPROVAL_WORKER_PATH="$STATE/bin/formula-worker"

case "$DATABASE_URL" in
  *127.0.0.1*|*localhost*) ;;
  *) fail "DATABASE_URL is not loopback; refusing" ;;
esac

if [ "$MODE" = "--check" ]; then
  echo "[dev-up] preflight OK (ports pg=$PGPORT redis=$REDISPORT api=$APIPORT web=$WEBPORT)"
  exit 0
fi

PIDS=()
cleanup() {
  for pid in "${PIDS[@]:-}"; do kill "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT INT TERM

# --- Infrastructure: Docker Compose if available, else local binaries. ---
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "[dev-up] starting postgres+redis via docker compose"
  PGPORT="$PGPORT" REDISPORT="$REDISPORT" docker compose up -d --wait
else
  PG_BIN="${PG_BIN:-$(command -v initdb || true)}"
  if [ -z "$PG_BIN" ]; then
    for cand in "$HOME/workspace/tools/almeaa-stack/node_modules/@embedded-postgres/linux-x64/native/bin/initdb" "$HOME/workspace/.r4-tools/pg18/bin/initdb"; do
      [ -x "$cand" ] && PG_BIN="$cand" && break
    done
  fi
  [ -n "$PG_BIN" ] || fail "no docker and no local PostgreSQL (set PG_BIN to initdb path)"
  PGDIR="$(dirname "$PG_BIN")"
  # Root containers: nobody cannot traverse the workspace, so stage the
  # PostgreSQL binaries under the state dir (outside the repo).
  if [ "$(id -u)" = "0" ]; then
    if [ ! -x "$STATE/pgnative/bin/postgres" ]; then
      mkdir -p "$STATE/pgnative"
      cp -a "$(dirname "$PGDIR")/." "$STATE/pgnative/" 2>/dev/null || true
    fi
    chmod -R a+rX "$STATE/pgnative" 2>/dev/null || true
    PGDIR="$STATE/pgnative/bin"
  fi
  # PostgreSQL refuses to run as root; drop to nobody in root containers.
  PG_RUN=()
  if [ "$(id -u)" = "0" ] && command -v runuser >/dev/null 2>&1; then
    PG_RUN=(runuser -u nobody -- env HOME=/tmp LD_LIBRARY_PATH="${LD_LIBRARY_PATH:-}")
    chown -R nobody:nogroup "$STATE" 2>/dev/null || chown -R nobody "$STATE"
  fi
  if [ ! -d "$STATE/pgdata" ]; then
    "${PG_RUN[@]}" "$PGDIR/initdb" -D "$STATE/pgdata" -U almeaa --auth=trust >/dev/null
  fi
  if ! "${PG_RUN[@]}" "$PGDIR/pg_ctl" -D "$STATE/pgdata" status >/dev/null 2>&1; then
    "${PG_RUN[@]}" "$PGDIR/pg_ctl" -D "$STATE/pgdata" -o "-p $PGPORT -h 127.0.0.1 -k $STATE" -l "$STATE/postgres.log" -w start
  fi
  if [ -x "$PGDIR/createdb" ]; then
    "$PGDIR/createdb" -h 127.0.0.1 -p "$PGPORT" -U almeaa almeaa 2>/dev/null || true
  else
    # Embedded PostgreSQL ships no createdb; use its default database.
    export DATABASE_URL="postgres://almeaa:almeaa@127.0.0.1:${PGPORT}/postgres?sslmode=disable"
  fi
  REDIS_BIN="${REDIS_BIN:-$(command -v redis-server || true)}"
  if [ -z "$REDIS_BIN" ]; then
    for cand in "$HOME/workspace/tools/almeaa-stack/redis-stable/src/redis-server" "$HOME/workspace/.r4-tools/redis-stable/src/redis-server"; do
      [ -x "$cand" ] && REDIS_BIN="$cand" && break
    done
  fi
  if [ -n "$REDIS_BIN" ]; then
    "$REDIS_BIN" --port "$REDISPORT" --daemonize yes --dir "$STATE" --dbfilename redis.rdb --save '' --appendonly no
  else
    echo "[dev-up] WARN: no redis-server; realtime degraded, API still runs"
  fi
fi

# --- Migrate + seed (idempotent; safe to re-run). ---
echo "[dev-up] migrate"
go run ./cmd/migrate up
echo "[dev-up] seed (rich demo: 2 schools)"
go run ./cmd/seed
if [ "$MODE" = "--seed" ]; then
  echo "[dev-up] seed complete"
  exit 0
fi

# --- Build + run api, worker, formula worker, web. ---
mkdir -p "$STATE/bin"
go build -o "$STATE/bin/api" ./cmd/api
go build -o "$STATE/bin/worker" ./cmd/worker
go build -o "$STATE/bin/formula-worker" ./cmd/formula-worker
"$STATE/bin/api" >"$STATE/api.log" 2>&1 & PIDS+=($!)
"$STATE/bin/worker" >"$STATE/worker.log" 2>&1 & PIDS+=($!)
if [ ! -d apps/web/node_modules ]; then
  (cd apps/web && npm ci)
fi
(cd apps/web && E2E_API_TARGET="http://127.0.0.1:${APIPORT}" npx vite --host 127.0.0.1 --port "$WEBPORT") >"$STATE/web.log" 2>&1 & PIDS+=($!)

for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${APIPORT}/health/ready" >/dev/null 2>&1 \
     && curl -fsS "http://127.0.0.1:${WEBPORT}/" >/dev/null 2>&1; then
    echo "[dev-up] ready: web http://127.0.0.1:${WEBPORT} api http://127.0.0.1:${APIPORT}"
    echo "[dev-up] demo accounts: admin@almeaa.com director@almeaa.com supervisor@almeaa.com teacher@almeaa.com student@almeaa.com parent@almeaa.com coach@almeaa.com director2@demo.almeaa.local"
    echo "[dev-up] dev-login (development only): POST /api/v1/auth/dev-login {provider:google|whatsapp|email,email:<demo account>}"
    echo "[dev-up] Ctrl+C stops api/worker/web (data kept in $STATE)"
    wait
    exit 0
  fi
  sleep 1
done
fail "stack did not become ready; see $STATE/*.log"
