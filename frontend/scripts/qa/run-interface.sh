#!/usr/bin/env bash
# Run from any checkout; pass an alternate test target as INTERFACE_CHECKOUT.
set -euo pipefail
driver="$(cd "$(dirname "$0")" && pwd)"
checkout="$(cd "${INTERFACE_CHECKOUT:-$driver/../../..}" && pwd)"
qa="$(mktemp -d)"
port="${QA_PORT:-10021}"
mode="${1:-baseline}"
: "${CHROME_BIN:?Set CHROME_BIN to a Chromium or Chrome executable}"
case "$mode" in
  baseline) : "${BASELINE_OUT:?Set BASELINE_OUT to an absolute output folder}"; script=interface-baseline.cjs ;;
  menu) script=menu-focus.cjs ;;
  timeline) script=timeline-reconnect.cjs ;;
  composer) script=composer-retry.cjs ;;
  sizing) script=composer-sizing.cjs ;;
  reply) script=reply-retry.cjs ;;
  attachment) script=attachment-share.cjs ;;
  build-identity) script=build-identity.cjs ;;
  *) echo "Usage: $0 [baseline|menu|timeline|composer|sizing|reply|attachment|build-identity]" >&2; exit 2 ;;
esac
trap 'if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf "$qa"' EXIT
(
  cd "$checkout/backend"
  exec env -i PATH="$PATH" HOME="$qa" NODE_ENV=test \
    JWT_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')" \
    SERVER_HOST_TYPE=express HOST=127.0.0.1 PORT="$port" DB_CLIENT=sqlite DB_FILE="$qa/verify.sqlite" \
    TRYCORD_DB_ENV_ONLY=1 TRYCORD_DB_CONFIG_FILE="$qa/database.json" TRYCORD_MIGRATION_LOG=0 \
    DOTENV_CONFIG_PATH="$qa/nonexistent.env" UPLOAD_DIR="$qa/uploads" TRYCORD_INSTANCE_ID=interface-qa \
    TRYCORD_APP_MOUNT=/app TRYCORD_CLIENT_DIR="$checkout/frontend/dist" ADMIN_USERNAMES=stabilityoperator \
    MAIL_MODE=disabled RATE_LIMIT_MAX=1500 COMMUNITY_DISCOVERY_ENABLED=off EMAIL_VERIFICATION_REQUIRED=off \
    node src/server.js
) > "$qa/backend.log" 2>&1 &
pid=$!
healthy() { curl -sf --noproxy '*' "http://127.0.0.1:$port/api/health" >/dev/null; }
for _ in {1..50}; do kill -0 "$pid" && healthy && break; sleep .2; done
kill -0 "$pid" && healthy || { cat "$qa/backend.log" >&2; exit 1; }
QA_PORT="$port" node "$driver/$script"
