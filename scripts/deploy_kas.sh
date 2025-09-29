#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT_NAME="$(basename "$0")"

DEFAULT_NETWORK="testnet"
DEFAULT_RPC_URL="https://soroban-testnet.stellar.org"
DEFAULT_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
DEFAULT_FAUCET_AMOUNT="30" # KAS units
DEFAULT_COOLDOWN_SECS="86400" # 24h
DEFAULT_ALLOWANCE_MULTIPLIER="10"
DEFAULT_ENV_FILE="$ROOT_DIR/.env.local"

# Debug flag can be toggled via --debug option or KAS_DEPLOY_DEBUG env
: "${DEBUG:=false}"

print_usage() {
  cat <<USAGE
Usage: $SCRIPT_NAME [options]

Required arguments:
  --controller-secret <secret>   Secret key (seed) for the controller admin（alias指定時は省略可）
  --controller-address <address> Public address for the controller admin (G...)
  --controller-alias <name>      stellar keys のエイリアス（署名に使用）
  --treasury-secret <secret>     Secret key (seed) for the treasury（alias指定時は省略可）
  --treasury-address <address>   Public address for the treasury (G...)
  --treasury-alias <name>        stellar keys のエイリアス（署名に使用）
  --event-id <uuid/hex>          Event identifier (UUID or 32-hex) for default faucet configuration.

Optional arguments:
  --asset-code <code>            Classic asset code (required unless --sac-id is given).
  --asset-issuer <G...>          Classic asset issuer address (required with --asset-code unless --sac-id is given).
  --sac-id <C...>                Precomputed SAC contract ID (optional; skips derivation).
  --network <name>               Stellar/Soroban CLI network name (default: ${DEFAULT_NETWORK}).
  --rpc-url <url>                RPC endpoint (default: ${DEFAULT_RPC_URL}).
  --network-passphrase <text>    Network passphrase (default: ${DEFAULT_NETWORK_PASSPHRASE}).
  --admin <address>              Controller admin address (repeatable, defaults to controller address).
  --faucet-amount <kas>          Faucet payout amount in KAS (default: ${DEFAULT_FAUCET_AMOUNT}).
  --cooldown <seconds>           Faucet cooldown in seconds (default: ${DEFAULT_COOLDOWN_SECS}).
  --allowance <kas>              Allowance set for controller (defaults to faucet-amount * ${DEFAULT_ALLOWANCE_MULTIPLIER}).
  --topup-allowance <kas>        Additional allowance top-up (added to base allowance).
  --env-file <path>              Target env file for updates (default: ${DEFAULT_ENV_FILE}).
  --system-contracts             Attempt to upsert kas contract ID into Postgres via DATABASE_URL + psql.
  --debug                        Enable verbose debug logging (RPC requests, responses, derived values).
  --dry-run                      Print commands without executing (still updates JSON summary).
  --execute                      Disable dry-run mode (commands will be submitted).
  --help                         Show this help and exit.

Environment variables read when present:
  DATABASE_URL                   Postgres connection string (used when --system-contracts is provided).
  KAS_DEFAULT_EVENT_ID           Used if --event-id is omitted (fallback only).
  EXPIRATION_LEDGER_BUFFER       Additional ledgers added to latest ledger (default: 5000)
  MAX_TTL                        TTL upper bound relative to latest ledger (default: 3110400)
  EXPIRATION_LEDGER_VALUE        Override expiration_ledger directly when RPC is unavailable
USAGE
}

fatal() {
  echo "[ERROR] $*" >&2
  exit 1
}

warn() {
  echo "[WARN] $*" >&2
}

info() {
  echo "[INFO] $*" >&2
}

debug() {
  if [[ "${DEBUG}" == "true" || "${KAS_DEPLOY_DEBUG:-false}" == "true" ]]; then
    echo "[DEBUG] $*" >&2
  fi
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || fatal "Required command '$1' not found in PATH"
}

CLI_BIN=""
if command -v stellar >/dev/null 2>&1; then
  CLI_BIN="stellar"
elif command -v soroban >/dev/null 2>&1; then
  CLI_BIN="soroban"
else
  fatal "Neither 'stellar' nor 'soroban' CLI found; install Stellar CLI (ex Soroban CLI)."
fi

require_cmd cargo
require_cmd python3
require_cmd curl

PASSKEY_FACTORY_ID="${PASSKEY_FACTORY_CONTRACT_ID:-PASSKEY_FACTORY_PENDING}"
PASSKEY_REGISTRY_ID="${PASSKEY_REGISTRY_CONTRACT_ID:-PASSKEY_REGISTRY_PENDING}"
PASSKEY_POLICY_ID="${PASSKEY_POLICY_CONTRACT_ID:-PASSKEY_POLICY_PENDING}"
SBT_CONTRACT_ID_FALLBACK="${POAP_SBT_CONTRACT_ID:-${SBT_CONTRACT_ID:-SBT_CONTRACT_PENDING}}"

# Defaults
ASSET_CODE="${KAS_ASSET_CODE:-}"
ASSET_ISSUER="${KAS_ASSET_ISSUER:-}"
SAC_ID_INPUT="${KAS_SAC_ID:-}"

NETWORK="$DEFAULT_NETWORK"
RPC_URL="$DEFAULT_RPC_URL"
NETWORK_PASSPHRASE="$DEFAULT_NETWORK_PASSPHRASE"
FAUCET_AMOUNT_KAS="$DEFAULT_FAUCET_AMOUNT"
COOLDOWN_SECS="$DEFAULT_COOLDOWN_SECS"
ALLOWANCE_KAS=""
TOPUP_KAS="0"
ENV_FILE="$DEFAULT_ENV_FILE"
DRY_RUN=false
UPDATE_SYSTEM_CONTRACTS=false
CONTROLLER_SECRET=""
CONTROLLER_ADDRESS=""
CONTROLLER_ALIAS=""
TREASURY_SECRET=""
TREASURY_ADDRESS=""
TREASURY_ALIAS=""
EVENT_ID_INPUT="${KAS_DEFAULT_EVENT_ID:-}"
ADMIN_ADDRESSES=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --asset-code)
      ASSET_CODE="${2:-}"; shift 2 ;;
    --asset-issuer)
      ASSET_ISSUER="${2:-}"; shift 2 ;;
    --sac-id)
      SAC_ID_INPUT="${2:-}"; shift 2 ;;
    --controller-secret)
      CONTROLLER_SECRET="${2:-}"; shift 2 ;;
    --controller-address)
      CONTROLLER_ADDRESS="${2:-}"; shift 2 ;;
    --controller-alias)
      CONTROLLER_ALIAS="${2:-}"; shift 2 ;;
    --treasury-secret)
      TREASURY_SECRET="${2:-}"; shift 2 ;;
    --treasury-address)
      TREASURY_ADDRESS="${2:-}"; shift 2 ;;
    --treasury-alias)
      TREASURY_ALIAS="${2:-}"; shift 2 ;;
    --event-id)
      EVENT_ID_INPUT="${2:-}"; shift 2 ;;
    --network)
      NETWORK="${2:-}"; shift 2 ;;
    --rpc-url)
      RPC_URL="${2:-}"; shift 2 ;;
    --network-passphrase)
      NETWORK_PASSPHRASE="${2:-}"; shift 2 ;;
    --admin)
      ADMIN_ADDRESSES+=("${2:-}"); shift 2 ;;
    --faucet-amount)
      FAUCET_AMOUNT_KAS="${2:-}"; shift 2 ;;
    --cooldown)
      COOLDOWN_SECS="${2:-}"; shift 2 ;;
    --allowance)
      ALLOWANCE_KAS="${2:-}"; shift 2 ;;
    --topup-allowance)
      TOPUP_KAS="${2:-}"; shift 2 ;;
    --env-file)
      ENV_FILE="${2:-}"; shift 2 ;;
    --system-contracts)
      UPDATE_SYSTEM_CONTRACTS=true; shift 1 ;;
    --debug)
      DEBUG=true; shift 1 ;;
    --dry-run)
      DRY_RUN=true; shift 1 ;;
    --execute)
      DRY_RUN=false; shift 1 ;;
    --help|-h)
      print_usage; exit 0 ;;
    *)
      fatal "Unknown argument: $1" ;;
  esac
done


if [[ -z "$CONTROLLER_ALIAS" ]]; then
  [[ -n "$CONTROLLER_SECRET" ]] || fatal "--controller-secret or --controller-alias is required"
fi
[[ -n "$CONTROLLER_ADDRESS" ]] || fatal "--controller-address is required"
if [[ -z "$TREASURY_ALIAS" ]]; then
  [[ -n "$TREASURY_SECRET" ]] || fatal "--treasury-secret or --treasury-alias is required"
fi
[[ -n "$TREASURY_ADDRESS" ]] || fatal "--treasury-address is required"
[[ -n "$EVENT_ID_INPUT" ]] || fatal "--event-id is required (or set KAS_DEFAULT_EVENT_ID env)"

if [[ ${#ADMIN_ADDRESSES[@]} -eq 0 ]]; then
  ADMIN_ADDRESSES+=("$CONTROLLER_ADDRESS")
fi

# Validate addresses
validate_address() {
  local addr="$1"
  [[ "$addr" =~ ^G[A-Z2-7]{55}$ ]] || fatal "Invalid StrKey account address: $addr"
}

validate_str_seed() {
  local seed="$1"
  [[ "$seed" =~ ^S[A-Z2-7]{55}$ ]] || fatal "Invalid StrKey secret seed: $seed"
}

validate_address "$CONTROLLER_ADDRESS"
validate_address "$TREASURY_ADDRESS"
if [[ -z "$CONTROLLER_ALIAS" ]]; then validate_str_seed "$CONTROLLER_SECRET"; fi
if [[ -z "$TREASURY_ALIAS" ]]; then validate_str_seed "$TREASURY_SECRET"; fi
for admin in "${ADMIN_ADDRESSES[@]}"; do
  validate_address "$admin"
done

# Parse event id (allow UUID with dashes or 32 hex)
normalize_event_id() {
  local input="${1//-/}"
  input="${input,,}"
  [[ ${#input} -eq 32 ]] || fatal "Event ID must be 16-byte hex (32 chars) or UUID"
  [[ "$input" =~ ^[0-9a-f]{32}$ ]] || fatal "Event ID must be hex"
  echo "$input"
}
EVENT_ID_HEX="$(normalize_event_id "$EVENT_ID_INPUT")"

# Utility to convert decimal KAS to minimal units (stroops = 10^7)
kas_to_minimal() {
  python3 -c 'import decimal, sys
value = decimal.Decimal(sys.stdin.read().strip())
scale = decimal.Decimal("1e7")
result = int((value * scale).to_integral_value(rounding=decimal.ROUND_HALF_UP))
print(result)' <<<"$1"
}

F_Amt_Min="$(kas_to_minimal "$FAUCET_AMOUNT_KAS")"

if [[ -z "$ALLOWANCE_KAS" ]]; then
  ALLOWANCE_KAS=$(python3 -c 'import decimal, sys
faucet = decimal.Decimal(sys.stdin.readline().strip())
mult = decimal.Decimal(sys.stdin.readline().strip())
print(faucet * mult)' <<<"$FAUCET_AMOUNT_KAS
$DEFAULT_ALLOWANCE_MULTIPLIER")
fi
Allowance_Min="$(kas_to_minimal "$ALLOWANCE_KAS")"
Topup_Min="$(kas_to_minimal "$TOPUP_KAS")"
Total_Allowance_Min="$Allowance_Min"

CONTROLLER_WASM="$ROOT_DIR/target/wasm32v1-none/release/kas_controller.wasm"

EXPIRATION_LEDGER_BUFFER="${EXPIRATION_LEDGER_BUFFER:-5000}"
# 最大延長幅（現在レジャーからの加算上限）。SAC 側の制約に合わせる（約36日=3,110,400）。
MAX_TTL="${MAX_TTL:-3110400}"
# 事前に環境変数で渡された値があれば優先（ここで潰さない）
: "${EXPIRATION_LEDGER_VALUE:=}"

latest_ledger_sequence() {
  local payload response sequence curl_exit=0
  payload='{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}'
  debug "Requesting latest ledger sequence (url=$RPC_URL)"
  debug "RPC payload: $payload"
  if ! response=$(curl -sS \
    -H 'Content-Type: application/json' \
    --data "$payload" \
    "$RPC_URL" 2>/dev/null); then
    curl_exit=$?
    debug "curl request to $RPC_URL failed (exit=$curl_exit)"
  elif [[ -z "$response" ]]; then
    debug "RPC $RPC_URL returned empty response"
  else
    debug "RPC raw response: $response"
    sequence=$(python3 -c 'import json, sys
data = json.load(sys.stdin)
print(int(data["result"]["sequence"]))' <<<"$response" 2>/dev/null)
    if [[ -n "$sequence" ]]; then
      debug "Parsed latest ledger sequence: $sequence"
      echo "$sequence"
      return 0
    fi
    debug "Failed to parse latest ledger sequence from response"
  fi

  if [[ "$CLI_BIN" == "stellar" ]]; then
    debug "Falling back to 'stellar ledger latest'"
    local cli_json cli_sequence
    if cli_json=$("$CLI_BIN" ledger latest \
      --network "$NETWORK" \
      --rpc-url "$RPC_URL" \
      --network-passphrase "$NETWORK_PASSPHRASE" \
      --output json 2>/dev/null); then
      debug "CLI raw response: $cli_json"
      cli_sequence=$(python3 -c 'import json, sys
data = json.load(sys.stdin)
print(int(data["sequence"]))' <<<"$cli_json" 2>/dev/null)
      if [[ -n "$cli_sequence" ]]; then
        debug "Parsed CLI latest ledger sequence: $cli_sequence"
        echo "$cli_sequence"
        return 0
      fi
      debug "Failed to parse CLI latest ledger sequence"
    else
      debug "stellar ledger latest command failed"
    fi
  else
    debug "CLI fallback unavailable for $CLI_BIN"
  fi

  return 1
}

expiration_ledger() {
  if [[ -n "$EXPIRATION_LEDGER_VALUE" ]]; then
    debug "Using pre-set EXPIRATION_LEDGER_VALUE=$EXPIRATION_LEDGER_VALUE"
    echo "$EXPIRATION_LEDGER_VALUE"
    return 0
  fi

  local seq
  if seq=$(latest_ledger_sequence); then
    local buffer="$EXPIRATION_LEDGER_BUFFER"
    # 上限を超えないようにバッファを制限
    if (( buffer > MAX_TTL )); then
      warn "EXPIRATION_LEDGER_BUFFER=$buffer is greater than MAX_TTL=$MAX_TTL; capping to MAX_TTL"
      buffer="$MAX_TTL"
    fi
    EXPIRATION_LEDGER_VALUE=$((seq + buffer))
    info "Ledger sequence=$seq → expiration ledger set to $EXPIRATION_LEDGER_VALUE (buffer=$buffer, max_ttl=$MAX_TTL)"
  else
    if [[ -n "$EXPIRATION_LEDGER_VALUE" ]]; then
      warn "Failed to fetch latest ledger sequence; using pre-set EXPIRATION_LEDGER_VALUE=$EXPIRATION_LEDGER_VALUE"
    else
      fatal "Failed to fetch latest ledger sequence from $RPC_URL and EXPIRATION_LEDGER_VALUE not provided. Ensure RPC connectivity or export EXPIRATION_LEDGER_VALUE manually (e.g. latest_ledger+${MAX_TTL})."
    fi
  fi

  echo "$EXPIRATION_LEDGER_VALUE"
}

run_cmd() {
  if $DRY_RUN; then
    echo "[DRY-RUN] $*"
  else
    eval "$@"
  fi
}

build_wasm() {
  info "Compiling WASM artifacts"
  run_cmd "cargo build --target wasm32v1-none --release -p kas-controller"
  if $DRY_RUN; then
    return
  fi
  [[ -f "$CONTROLLER_WASM" ]] || fatal "Controller WASM not found at $CONTROLLER_WASM"
}

# Deploy helpers
deploy_contract() {
  local wasm_path="$1"; shift
  local secret="$1"; shift
  local source="$1"; shift
  local cmd=(
    "$CLI_BIN" contract deploy
    --wasm "$wasm_path"
    --network "$NETWORK"
    --rpc-url "$RPC_URL"
    --network-passphrase "$NETWORK_PASSPHRASE"
    --source-account "$source"
    --sign-with-key "$secret"
  )
  cmd+=("$@")
  if $DRY_RUN; then
    echo "[DRY-RUN] ${cmd[*]}" >&2
    echo "CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
  else
    local output
    if ! output=$("${cmd[@]}" 2>&1); then
      echo "$output" >&2
      fatal "contract deploy failed"
    fi
    echo "$output" >&2
    local contract_id
    contract_id=$(echo "$output" | grep -Eo 'C[A-Z0-9]{55}' | head -n1 || true)
    [[ -n "$contract_id" ]] || fatal "Failed to parse contract ID from deploy output"
    echo "$contract_id"
  fi
}

invoke_contract() {
  local contract_id="$1"
  local function="$2"
  local secret="$3"
  local source="$4"
  shift 4
  local args=("$@")
  local cmd=(
    "$CLI_BIN" contract invoke
    --id "$contract_id"
    --network "$NETWORK"
    --rpc-url "$RPC_URL"
    --network-passphrase "$NETWORK_PASSPHRASE"
    --source-account "$source"
    --sign-with-key "$secret"
    --
    "$function"
  )
  for arg in "${args[@]}"; do
    cmd+=("$arg")
  done
  if $DRY_RUN; then
    echo "[DRY-RUN] ${cmd[*]}" >&2
  else
    echo "[EXEC] ${cmd[*]}" >&2
    local output
    if ! output=$("${cmd[@]}" 2>&1); then
      echo "$output" >&2
      fatal "contract invoke '$function' failed"
    fi
    echo "$output" >&2
  fi
}

format_admin_json() {
  local first=true
  local formatted="["
  for admin in "${ADMIN_ADDRESSES[@]}"; do
    if $first; then
      formatted+="\"$admin\""
      first=false
    else
      formatted+=",\"$admin\""
    fi
  done
  formatted+="]"
  echo "$formatted"
}

update_env_var() {
  local file="$1" key="$2" value="$3"
  local tmp
  tmp="$(mktemp)"
  if [[ -f "$file" ]]; then
    if grep -q "^$key=" "$file"; then
      sed "s|^$key=.*|$key=$value|" "$file" >"$tmp"
    else
      cat "$file" >"$tmp"
      echo "$key=$value" >>"$tmp"
    fi
  else
    local timestamp
    timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    echo "# Generated by $SCRIPT_NAME on $timestamp" >"$tmp"
    echo "$key=$value" >>"$tmp"
  fi
  mv "$tmp" "$file"
}

# Derive or validate SAC ID for a classic asset
derive_sac_id() {
  if [[ -n "$SAC_ID_INPUT" ]]; then
    echo "$SAC_ID_INPUT"
    return 0
  fi
  if [[ -z "$ASSET_CODE" || -z "$ASSET_ISSUER" ]]; then
    fatal "--asset-code and --asset-issuer are required unless --sac-id is provided"
  fi
  local asset_ref="$ASSET_CODE:$ASSET_ISSUER"
  local cmd="$CLI_BIN contract id asset --asset '$asset_ref' --network '$NETWORK' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE'"
  if $DRY_RUN; then
    echo "[DRY-RUN] $cmd" >&2
    echo "CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    return 0
  fi
  local out
  if ! out=$(eval "$cmd" 2>&1); then
    echo "$out" >&2
    fatal "Failed to derive SAC ID for asset $asset_ref"
  fi
  local cid
  cid=$(echo "$out" | grep -Eo 'C[A-Z0-9]{55}' | head -n1 || true)
  [[ -n "$cid" ]] || fatal "Could not parse SAC contract ID from CLI output"
  echo "$cid"
}

psql_upsert_system_contracts() {
  local kas_id="$1" controller_id="$2"
  local sql
  sql=$(cat <<SQL
DO $$
DECLARE
  existing_id uuid;
BEGIN
  SELECT id INTO existing_id FROM system_contracts LIMIT 1;
  IF existing_id IS NULL THEN
    INSERT INTO system_contracts (passkey_factory_id, passkey_registry_id, passkey_policy_id, kas_contract_id, sbt_contract_id)
    VALUES ('$PASSKEY_FACTORY_ID', '$PASSKEY_REGISTRY_ID', '$PASSKEY_POLICY_ID', '$kas_id', '$SBT_CONTRACT_ID_FALLBACK');
  ELSE
    UPDATE system_contracts
       SET kas_contract_id = '$kas_id',
           updated_at = NOW()
     WHERE id = existing_id;
  END IF;
END $$;
SQL
)
  if [[ -z "${DATABASE_URL:-}" ]]; then
    warn "DATABASE_URL not set; skipping system_contracts upsert"
    return
  fi
  require_cmd psql
  if $DRY_RUN; then
    echo "[DRY-RUN] psql <<'SQL'\n$sql\nSQL"
  else
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "$sql"
  fi
}

main() {
  build_wasm

  local TOKEN_CONTRACT_ID=""
  info "Resolving SAC for classic asset"
  TOKEN_CONTRACT_ID=$(derive_sac_id)
  info "Using SAC contract ID: $TOKEN_CONTRACT_ID"

  # 署名者（alias優先）。CLI都合で source-account / sign-with-key ともに alias か secret を渡す
  local CTRL_SIGN SRC_CTRL TRE_SIGN SRC_TRE
  if [[ -n "$CONTROLLER_ALIAS" ]]; then
    CTRL_SIGN="$CONTROLLER_ALIAS"; SRC_CTRL="$CONTROLLER_ALIAS"
  else
    CTRL_SIGN="$CONTROLLER_SECRET"; SRC_CTRL="$CONTROLLER_SECRET"
  fi
  if [[ -n "$TREASURY_ALIAS" ]]; then
    TRE_SIGN="$TREASURY_ALIAS"; SRC_TRE="$TREASURY_ALIAS"
  else
    TRE_SIGN="$TREASURY_SECRET"; SRC_TRE="$TREASURY_SECRET"
  fi

  info "Deploying kas_controller"
  CONTROLLER_CONTRACT_ID=$(deploy_contract "$CONTROLLER_WASM" "$CTRL_SIGN" "$SRC_CTRL")
  info "Controller contract ID: $CONTROLLER_CONTRACT_ID"

  if [[ ${#ADMIN_ADDRESSES[@]} -eq 0 ]]; then
    fatal "at least one admin is required"
  fi
  local ADMIN_JSON="$(format_admin_json)"

  local INIT_ARGS=(
    "--token" "$TOKEN_CONTRACT_ID"
    "--treasury" "$TREASURY_ADDRESS"
    "--decimals" "7"
    "--admins" "$ADMIN_JSON"
  )

  info "Initializing controller"
  invoke_contract "$CONTROLLER_CONTRACT_ID" "init" "$CTRL_SIGN" "$SRC_CTRL" \
    "--token" "$TOKEN_CONTRACT_ID" \
    "--treasury" "$TREASURY_ADDRESS" \
    "--decimals" "7" \
    "--admins" "$ADMIN_JSON"

  local EXP_LEDGER
  EXP_LEDGER=$(expiration_ledger)

  info "Approving allowance ($ALLOWANCE_KAS KAS)"
  invoke_contract "$TOKEN_CONTRACT_ID" "approve" "$TRE_SIGN" "$SRC_TRE" \
    "--from" "$TREASURY_ADDRESS" \
    "--spender" "$CONTROLLER_CONTRACT_ID" \
    "--amount" "$Total_Allowance_Min" \
    "--expiration_ledger" "$EXP_LEDGER"

  info "Configuring default faucet"
  invoke_contract "$CONTROLLER_CONTRACT_ID" "set-faucet-config" "$CTRL_SIGN" "$SRC_CTRL" \
    "--caller" "$CONTROLLER_ADDRESS" \
    "--event-id" "$EVENT_ID_HEX" \
    "--amount" "$F_Amt_Min" \
    "--cooldown-secs" "$COOLDOWN_SECS" \
    "--enabled" "true"

  if [[ "$Topup_Min" != "0" ]]; then
    info "Applying allowance top-up (${TOPUP_KAS} KAS)"
    NEW_TOTAL=$((Total_Allowance_Min + Topup_Min))
    EXP_LEDGER=$(expiration_ledger)
    invoke_contract "$TOKEN_CONTRACT_ID" "approve" "$TRE_SIGN" "$SRC_TRE" \
      "--from" "$TREASURY_ADDRESS" \
      "--spender" "$CONTROLLER_CONTRACT_ID" \
      "--amount" "$NEW_TOTAL" \
      "--expiration_ledger" "$EXP_LEDGER"
    Total_Allowance_Min=$NEW_TOTAL
  fi

  # Base envs
  update_env_var "$ENV_FILE" "KAS_CONTRACT_ID" "$TOKEN_CONTRACT_ID"
  update_env_var "$ENV_FILE" "KAS_CONTROLLER_CONTRACT_ID" "$CONTROLLER_CONTRACT_ID"
  update_env_var "$ENV_FILE" "KAS_TREASURY_ADDRESS" "$TREASURY_ADDRESS"
  update_env_var "$ENV_FILE" "KAS_DECIMALS" "7"
  update_env_var "$ENV_FILE" "KAS_NETWORK" "$NETWORK"

  # SAC 固定のため、関連環境変数を設定
  [[ -n "$ASSET_CODE" ]] && update_env_var "$ENV_FILE" "KAS_ASSET_CODE" "$ASSET_CODE"
  [[ -n "$ASSET_ISSUER" ]] && update_env_var "$ENV_FILE" "KAS_ASSET_ISSUER" "$ASSET_ISSUER"
  update_env_var "$ENV_FILE" "KAS_SAC_ID" "$TOKEN_CONTRACT_ID"

  if $UPDATE_SYSTEM_CONTRACTS; then
    psql_upsert_system_contracts "$TOKEN_CONTRACT_ID" "$CONTROLLER_CONTRACT_ID"
  fi

  ADMIN_LIST=$(IFS=,; echo "${ADMIN_ADDRESSES[*]}")
  export ADMIN_LIST
  ADMIN_JSON=$(python3 - <<'PY'
import json, os
admins = [a for a in os.environ.get('ADMIN_LIST', '').split(',') if a]
print(json.dumps(admins))
PY
)

  cat <<JSON
{
  "token_contract_id": "$TOKEN_CONTRACT_ID",
  "controller_contract_id": "$CONTROLLER_CONTRACT_ID",
  "treasury_address": "$TREASURY_ADDRESS",
  "faucet": {
    "event_id_hex": "$EVENT_ID_HEX",
    "amount_minimal": "$F_Amt_Min",
    "cooldown_secs": $COOLDOWN_SECS
  },
  "allowance_minimal": "$Total_Allowance_Min",
  "env_file": "$ENV_FILE",
  "admins": $ADMIN_JSON,
  "network": {
    "name": "$NETWORK",
    "rpc_url": "$RPC_URL"
  }
}
JSON

  info "Deployment complete"
}

main "$@"
