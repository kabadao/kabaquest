#!/usr/bin/env bash
set -euo pipefail

NETWORK="${NETWORK:-testnet}"
RPC="${RPC:-https://soroban-testnet.stellar.org}"
PASSPHRASE="${PASSPHRASE:-Test SDF Network ; September 2015}"
SOURCE="${SOURCE:-sbt_issuer}"   # `stellar keys add sbt_issuer --secret-key ...` で SBT 発行者キーを登録しておく
SIGN_WITH_KEY="${SIGN_WITH_KEY:-$SOURCE}" # 署名に利用する alias またはシークレットキー
WASM="target/wasm32v1-none/release/poap_sbt.wasm"
OPT_WASM="target/wasm32v1-none/release/poap_sbt.optimized.wasm"
DEBUG="${DEBUG:-false}"

debug() {
  if [[ "$DEBUG" == "true" ]]; then
    echo "[debug] $*"
  fi
}

debug "NETWORK=$NETWORK"
debug "RPC=$RPC"
debug "SOURCE=$SOURCE"
debug "SIGN_WITH_KEY=$SIGN_WITH_KEY"
debug "INIT_ADMIN_ADDRESS=${INIT_ADMIN_ADDRESS:-<empty>}"
debug "INIT_EVENT_ID_HEX=${INIT_EVENT_ID_HEX:-<empty>}"
debug "INIT_METADATA_CID=${INIT_METADATA_CID:-<empty>}"
debug "INIT_METADATA_SHA256=${INIT_METADATA_SHA256:-<empty>}"
debug "stellar version: $(stellar --version 2>/dev/null || echo 'unknown')"

if [[ "$DEBUG" == "true" ]]; then
  echo "[debug] DEBUG モードを有効化し、コマンドトレースを出力します"
  set -x
  trap 'set +x' EXIT
fi

echo "== 1. Build =="
cargo_cmd=(cargo build -p poap-sbt --target wasm32v1-none --release)
debug "実行コマンド: ${cargo_cmd[*]}"
cargo build -p poap-sbt --target wasm32v1-none --release

echo "== 2. Optimize =="
debug "実行コマンド: stellar contract optimize --wasm $WASM"
stellar contract optimize --wasm "$WASM"

echo "== 3. Compute wasm hash =="
HASH=$(sha256sum "$OPT_WASM" | awk '{print $1}')
echo "  wasm hash: $HASH"
debug "SHA256 OPT_WASM=$HASH"

echo "== 4. Upload (forcing no-cache) =="
UPLOAD_CMD=(
  stellar contract upload
  --source-account "$SOURCE"
  --sign-with-key "$SIGN_WITH_KEY"
  --network "$NETWORK"
  --rpc-url "$RPC"
  --network-passphrase "$PASSPHRASE"
  --wasm "$OPT_WASM"
)
debug "実行コマンド: ${UPLOAD_CMD[*]}"
"${UPLOAD_CMD[@]}"

echo "== 5. Deploy (admin constructor) =="
# 環境変数またはデフォルト値からメタ情報を供給
# SOURCE がエイリアスの場合に公開鍵を解決
RESOLVED_ADMIN_ADDRESS=$(stellar keys address "$SOURCE" 2>/dev/null || true)
debug "RESOLVED_ADMIN_ADDRESS=${RESOLVED_ADMIN_ADDRESS:-<empty>}"
if [[ -z "${INIT_ADMIN_ADDRESS:-}" ]]; then
  if [[ -n "$RESOLVED_ADMIN_ADDRESS" ]]; then
    INIT_ADMIN_ADDRESS="$RESOLVED_ADMIN_ADDRESS"
  else
    INIT_ADMIN_ADDRESS="$SOURCE"
  fi
fi
debug "FINAL_INIT_ADMIN_ADDRESS=$INIT_ADMIN_ADDRESS"
INIT_EVENT_ID_HEX=${INIT_EVENT_ID_HEX:-00000000000000000000000000000000}
INIT_METADATA_CID=${INIT_METADATA_CID:-bafybeigdyrzt5bprxhknsqn27gnwyerkd47lefel55pmtltkrq3w5uqw4e}
INIT_METADATA_SHA256=${INIT_METADATA_SHA256:-demo-metadata-sha256}
debug "DEFAULTED INIT_EVENT_ID_HEX=$INIT_EVENT_ID_HEX"
debug "DEFAULTED INIT_METADATA_CID=$INIT_METADATA_CID"
debug "DEFAULTED INIT_METADATA_SHA256=$INIT_METADATA_SHA256"

DEPLOY_SALT=$(openssl rand -hex 32)
debug "DEPLOY_SALT=$DEPLOY_SALT"

DEPLOY_CMD=(
  stellar contract deploy
  --source-account "$SOURCE"
  --sign-with-key "$SIGN_WITH_KEY"
  --network "$NETWORK"
  --rpc-url "$RPC"
  --network-passphrase "$PASSPHRASE"
  --ignore-checks
  --wasm "$OPT_WASM"
  --salt "$DEPLOY_SALT"
  --
  --admin "$INIT_ADMIN_ADDRESS"
)
debug "実行コマンド: ${DEPLOY_CMD[*]}"

CONTRACT_ID=$("${DEPLOY_CMD[@]}" | tail -n1)

echo "  contract id: $CONTRACT_ID"
debug "DEPLOYED CONTRACT_ID=$CONTRACT_ID"

COMMON_INVOKE_ARGS=(
  --id "$CONTRACT_ID"
  --source-account "$SOURCE"
  --sign-with-key "$SIGN_WITH_KEY"
  --network "$NETWORK"
  --rpc-url "$RPC"
  --network-passphrase "$PASSPHRASE"
)
debug "COMMON_INVOKE_ARGS=${COMMON_INVOKE_ARGS[*]}"

SUPPORTS_AUTH=false
if stellar contract invoke --help 2>&1 | grep -q -- '--auth'; then
  SUPPORTS_AUTH=true
fi
debug "SUPPORTS_AUTH=$SUPPORTS_AUTH"

invoke_contract() {
  local function_name="$1"
  shift
  local args=("$@")
  local cmd=(stellar contract invoke "${COMMON_INVOKE_ARGS[@]}")
  if [[ "$SUPPORTS_AUTH" == true ]]; then
    cmd+=(--auth "account:$INIT_ADMIN_ADDRESS")
  fi
  cmd+=(-- "$function_name" "${args[@]}")
  debug "invoke command: ${cmd[*]}"
  "${cmd[@]}"
}

echo "== 6. (Optional) Initialize contract metadata =="
if [[ -n "${INIT_METADATA_CID}" ]] && [[ -n "${INIT_METADATA_SHA256}" ]]; then
  invoke_contract init_metadata \
    --admin "$INIT_ADMIN_ADDRESS" \
    --cid "$INIT_METADATA_CID" \
    --event-id "$INIT_EVENT_ID_HEX" \
    --sha256 "$INIT_METADATA_SHA256"
else
  echo "  Skipped: INIT_METADATA_CID / INIT_METADATA_SHA256 are not fully set"
fi

echo "== 7. (Optional) Set event meta =="
if [[ -n "${INIT_EVENT_ID_HEX}" ]] && [[ -n "${INIT_METADATA_CID}" ]] && [[ -n "${INIT_METADATA_SHA256}" ]]; then
  invoke_contract set_event_meta \
    --admin "$INIT_ADMIN_ADDRESS" \
    --event-id "$INIT_EVENT_ID_HEX" \
    --cid "$INIT_METADATA_CID" \
    --sha256 "$INIT_METADATA_SHA256"
else
  echo "  Skipped: INIT_EVENT_ID_HEX / INIT_METADATA_CID / INIT_METADATA_SHA256 are not fully set"
fi

echo "done"
