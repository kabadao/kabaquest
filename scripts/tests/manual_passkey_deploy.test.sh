#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LIB_DIR="$ROOT_DIR/scripts/lib"
source "$LIB_DIR/env_utils.sh"

TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

ENV_FILE="$TEMP_DIR/.env.test"
SUMMARY_FILE="$TEMP_DIR/summary.json"
touch "$ENV_FILE"

backup="$(env_utils::backup_env "$ENV_FILE")"
[[ -f "$backup" ]] || { echo "backup not created"; exit 1; }

env_utils::set_env_var "$ENV_FILE" "TEST_KEY" "VALUE"
[[ $(grep -c '^TEST_KEY=VALUE$' "$ENV_FILE") -eq 1 ]]

payload='{"foo":"bar"}'
env_utils::write_json_summary "$SUMMARY_FILE" "$payload"
python3 - "$SUMMARY_FILE" <<'PY'
import json, sys
with open(sys.argv[1]) as fh:
    data = json.load(fh)
if data.get("foo") != "bar":
    raise SystemExit(1)
PY

echo "OK"
