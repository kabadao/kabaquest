#!/usr/bin/env bash
# Utility functions for environment file management and deployment summaries

set -euo pipefail

# shellcheck disable=SC2034
__ENV_UTILS_VERSION="0.1.0"

env_utils::timestamp() {
  date '+%Y%m%d%H%M%S'
}

env_utils::backup_env() {
  local env_file="$1"
  local ts backup
  if [[ ! -f "$env_file" ]]; then
    echo ""
    return 0
  fi
  ts=$(env_utils::timestamp)
  backup="${env_file}.${ts}.bak"
  cp "$env_file" "$backup"
  echo "$backup"
}

env_utils::restore_env() {
  local env_file="$1"
  local backup="$2"
  if [[ -n "$backup" && -f "$backup" ]]; then
    mv "$backup" "$env_file"
  fi
}

env_utils::set_env_var() {
  local env_file="$1"
  local key="$2"
  local value="$3"
  python3 - "$env_file" "$key" "$value" <<'PY'
import pathlib, sys
path = pathlib.Path(sys.argv[1])
key = sys.argv[2]
value = sys.argv[3]
if path.exists():
    lines = path.read_text().splitlines()
else:
    lines = []
updated = []
found = False
for line in lines:
    if line.startswith(f"{key}="):
        updated.append(f"{key}={value}")
        found = True
    else:
        updated.append(line)
if not found:
    updated.append(f"{key}={value}")
path.write_text("\n".join(updated) + "\n")
PY
}

env_utils::write_json_summary() {
  local summary_path="$1"
  local json_payload="$2"
  python3 - "$summary_path" "$json_payload" <<'PY'
import json, pathlib, sys
path = pathlib.Path(sys.argv[1])
payload = sys.argv[2]
try:
    data = json.loads(payload)
except json.JSONDecodeError as exc:
    raise SystemExit(f"Failed to decode summary JSON: {exc}")
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(data, indent=2) + "\n")
PY
}
