#!/bin/sh
# Applies pending D1 migrations, then serves the Worker with workerd.
# Runs under tini (see Dockerfile); wrangler is exec'd so it receives SIGTERM.
set -eu

APP_DIR="${APP_DIR:-/app}"
CONFIG="$APP_DIR/dist/server/wrangler.json"
DATA_DIR="${DATA_DIR:-/data}"
PORT="${PORT:-8787}"
DB_NAME="${D1_DATABASE_NAME:-warehouse-barcode}"
# Call wrangler's CLI directly: the `wrangler` bin is a launcher that spawns
# this file in a second process and doesn't forward SIGTERM to it.
WRANGLER_CLI="${WRANGLER_CLI:-/opt/wrangler/node_modules/wrangler/wrangler-dist/cli.js}"

# Secrets come from the container environment; hand only these to the Worker.
ENV_FILE="${TMPDIR:-/tmp}/warehouse-worker.env"
umask 077
: > "$ENV_FILE"
for key in GOOGLE_CLIENT_ID JWT_SECRET SUPERADMIN_EMAILS; do
  eval "value=\${$key:-}"
  if [ -n "$value" ]; then
    # Single-quoted dotenv values are taken literally.
    case "$value" in *"'"*) echo "entrypoint: $key must not contain a single quote" >&2; exit 1 ;; esac
    printf "%s='%s'\n" "$key" "$value" >> "$ENV_FILE"
  else
    echo "entrypoint: warning: $key is not set" >&2
  fi
done
umask 022

echo "entrypoint: applying D1 migrations to $DATA_DIR"
node --no-warnings "$WRANGLER_CLI" d1 migrations apply "$DB_NAME" \
  --local --persist-to "$DATA_DIR" --config "$CONFIG"

echo "entrypoint: starting on 0.0.0.0:$PORT"
exec node --no-warnings "$WRANGLER_CLI" dev \
  --config "$CONFIG" \
  --local \
  --ip 0.0.0.0 \
  --port "$PORT" \
  --persist-to "$DATA_DIR" \
  --env-file "$ENV_FILE" \
  --show-interactive-dev-session=false \
  --live-reload=false
