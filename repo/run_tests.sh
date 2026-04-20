#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPS_DIR="$ROOT_DIR/apps"
COMPOSE_FILE="$ROOT_DIR/docker-compose.yml"

if [[ ! -d "$APPS_DIR" ]]; then
  echo "No apps directory found at: $APPS_DIR"
  exit 1
fi

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "No docker compose file found at: $COMPOSE_FILE"
  exit 1
fi

echo "Bringing up Docker Compose services..."
docker compose -f "$COMPOSE_FILE" up -d

echo "Waiting for Postgres to accept connections..."
db_ready=false
for _ in {1..60}; do
  if docker compose -f "$COMPOSE_FILE" exec -T db pg_isready -U continuum -d continuum >/dev/null 2>&1; then
    db_ready=true
    break
  fi
  sleep 1
done

if [[ "$db_ready" = false ]]; then
  echo "Postgres did not become ready in time"
  exit 1
fi

ran_any=false

for package_json in "$APPS_DIR"/*/package.json; do
  if [[ ! -f "$package_json" ]]; then
    continue
  fi

  if node -e 'const fs=require("node:fs");const p=process.argv[1];const j=JSON.parse(fs.readFileSync(p,"utf8"));process.exit(j.scripts && j.scripts.test ? 0 : 1);' "$package_json"; then
    app_dir="$(dirname "$package_json")"
    app_name="$(basename "$app_dir")"

    echo ""
    echo "==> Installing dependencies for $app_name"
    if [[ -f "$app_dir/package-lock.json" ]]; then
      if ! (cd "$app_dir" && npm ci); then
        echo "npm ci failed for $app_name, retrying with clean install..."
        (cd "$app_dir" && rm -rf node_modules && npm install)
      fi
    else
      (cd "$app_dir" && npm install)
    fi

    if node -e 'const fs=require("node:fs");const p=process.argv[1];const j=JSON.parse(fs.readFileSync(p,"utf8"));const deps={...(j.dependencies||{}),...(j.devDependencies||{})};process.exit(deps["@playwright/test"] ? 0 : 1);' "$package_json"; then
      echo ""
      echo "==> Installing Playwright browser for $app_name"
      (cd "$app_dir" && npx playwright install chromium)
    fi

    echo ""
    echo "==> Running tests for $app_name"
    (cd "$app_dir" && npm test)
    ran_any=true
  fi
done

if [[ "$ran_any" = false ]]; then
  echo "No test scripts found in apps/*/package.json"
  exit 1
fi

echo ""
echo "All discovered test suites passed."
