#!/usr/bin/env bash

set -euo pipefail

if ! command -v stellar >/dev/null 2>&1; then
  echo "stellar CLI が見つかりません。mise などでインストールしてください。" >&2
  exit 1
fi

DEFAULT_PATH="backups/stellar_keys_$(date +%Y%m%d_%H%M%S).csv"
OUTPUT_PATH=${1:-$DEFAULT_PATH}

mkdir -p "$(dirname "$OUTPUT_PATH")"

ALIASES=$(stellar keys ls)

if [[ -z "$ALIASES" ]]; then
  echo "バックアップ対象のキーが見つかりません。" >&2
  exit 1
fi

{
  echo "alias,address,secret"
  while IFS= read -r ALIAS; do
    [[ -z "$ALIAS" ]] && continue

    ADDRESS=$(stellar keys public-key "$ALIAS")
    SECRET=$(stellar keys secret "$ALIAS")

    printf '"%s","%s","%s"\n' "$ALIAS" "$ADDRESS" "$SECRET"
  done <<< "$ALIASES"
} >"$OUTPUT_PATH"

echo "バックアップを保存しました: $OUTPUT_PATH"

