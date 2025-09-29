#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT_NAME="$(basename "$0")"

DEFAULT_NETWORK="testnet"
DEFAULT_RPC_URL="https://soroban-testnet.stellar.org"
DEFAULT_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
DEFAULT_ENV_FILE="$ROOT_DIR/.env.local"
VERBOSE=false
IGNORE_CHECKS=false

print_usage() {
  cat <<USAGE
Usage: $SCRIPT_NAME [options]

Required arguments:
  --deployer-address <address|alias>   Source account (address or key alias added via 'stellar keys add').
  --policy-admin <G...>               Admin address for test-policy constructor.

Optional arguments:
  --network <name>               Stellar CLI network name (default: ${DEFAULT_NETWORK}).
  --rpc-url <url>                RPC endpoint (default: ${DEFAULT_RPC_URL}).
  --network-passphrase <text>    Network passphrase (default: ${DEFAULT_NETWORK_PASSPHRASE}).
  --env-file <path>              Target env file for updates (default: ${DEFAULT_ENV_FILE}).
  --import-secret <S...>         Import secret seed into the given deployer alias if not present.
  --system-contracts             Attempt to upsert passkey contract IDs into Postgres via DATABASE_URL + psql.
  --dry-run                      Print commands without executing (still updates JSON summary).
  --ignore-checks                Add '--ignore-checks' to CLI deploy/invoke to bypass spec validation.
  --verbose                      Print additional debug information.
  --help                         Show this help and exit.

Environment variables read when present:
  DATABASE_URL                   Postgres connection string (used when --system-contracts is provided).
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

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || fatal "Required command '$1' not found in PATH"
}

require_cmd stellar
CLI_BIN="stellar"

require_cmd cargo
require_cmd python3

# Defaults
NETWORK="$DEFAULT_NETWORK"
RPC_URL="$DEFAULT_RPC_URL"
NETWORK_PASSPHRASE="$DEFAULT_NETWORK_PASSPHRASE"
ENV_FILE="$DEFAULT_ENV_FILE"
DRY_RUN=false
UPDATE_SYSTEM_CONTRACTS=false
DEPLOYER_ADDRESS=""
POLICY_ADMIN=""
IMPORT_SECRET=""
DEPLOYER_SECRET=""
TEMP_ALIAS=""

# Parse arguments
while [[ $# -gt 0 ]]; do
  case "$1" in
    --deployer-address)
      DEPLOYER_ADDRESS="${2:-}"; shift 2 ;;
    --policy-admin)
      POLICY_ADMIN="${2:-}"; shift 2 ;;
    --import-secret)
      IMPORT_SECRET="${2:-}"; shift 2 ;;
    --network)
      NETWORK="${2:-}"; shift 2 ;;
    --rpc-url)
      RPC_URL="${2:-}"; shift 2 ;;
    --network-passphrase)
      NETWORK_PASSPHRASE="${2:-}"; shift 2 ;;
    --env-file)
      ENV_FILE="${2:-}"; shift 2 ;;
    --system-contracts)
      UPDATE_SYSTEM_CONTRACTS=true; shift 1 ;;
    --ignore-checks)
      IGNORE_CHECKS=true; shift 1 ;;
    --dry-run)
      DRY_RUN=true; shift 1 ;;
    --verbose)
      VERBOSE=true; shift 1 ;;
    --help|-h)
      print_usage; exit 0 ;;
    *)
      fatal "Unknown argument: $1" ;;
  esac
done

# Validate required arguments
[[ -n "$DEPLOYER_ADDRESS" ]] || fatal "--deployer-address is required"
[[ -n "$POLICY_ADMIN" ]] || fatal "--policy-admin is required"

# Validate source account (G... address or registered key alias)
validate_source_account() {
  local src="$1"
  # Accept G... account address
  if [[ "$src" =~ ^G[A-Z2-7]{55}$ ]]; then
    return 0
  fi
  # Try Stellar CLI alias resolution
  if command -v stellar >/dev/null 2>&1; then
    if stellar keys public-key "$src" >/dev/null 2>&1; then
      return 0
    fi
    # Fallback to listing (both list/ls), strip colors/spaces
    if (stellar keys ls 2>/dev/null) | sed 's/\x1b\[[0-9;]*m//g' | awk '{print $2}' | grep -qx "$src"; then
      return 0
    fi
  fi
  # As a last resort, allow non-empty alias and let CLI error with a clear message
  warn "Unknown key alias '$src'; proceeding (CLI will fail if alias is invalid)"
  return 0
}

validate_source_account "$DEPLOYER_ADDRESS"

ensure_deployer_key() {
  # Resolve secret; prefer explicit import, fallback to keys storage
  local secret="$IMPORT_SECRET"
  if [[ -z "$secret" ]]; then
    local showed
    showed=$(stellar keys secret "$DEPLOYER_ADDRESS" 2>/dev/null || true)
    secret=$(echo "$showed" | grep -Eo 'S[0-9A-Z]{55}' | head -n1 || true)
    if $VERBOSE; then echo "[KEYS] resolved secret from alias: $([[ -n "$secret" ]] && echo yes || echo no)" >&2; fi
  fi
  if [[ -z "$secret" ]]; then
    fatal "No secret key found for '$DEPLOYER_ADDRESS'. Provide --import-secret or register key (stellar keys add)."
  fi
  DEPLOYER_SECRET="$secret"
  # Resolve public key for source-account
  if [[ "$DEPLOYER_ADDRESS" =~ ^G[A-Z2-7]{55}$ ]]; then
    RESOLVED_PUBLIC_KEY="$DEPLOYER_ADDRESS"
  else
    RESOLVED_PUBLIC_KEY=$(stellar keys public-key "$DEPLOYER_ADDRESS" 2>/dev/null || true)
  fi
  [[ -n "$RESOLVED_PUBLIC_KEY" ]] || fatal "Failed to resolve public key for '$DEPLOYER_ADDRESS'"
}

# WASM paths
SMART_WALLET_WASM="$ROOT_DIR/vendor/passkey-kit/contracts/target/wasm32v1-none/release/smart_wallet.wasm"
TEST_POLICY_WASM="$ROOT_DIR/target/wasm32v1-none/release/test_policy.wasm"

run_cmd() {
  if $DRY_RUN; then
    echo "[DRY-RUN] $*"
  else
    if $VERBOSE; then echo "[CMD] $*" >&2; fi
    eval "$@"
  fi
}

build_wasm() {
  info "Compiling WASM artifacts"
  run_cmd "cd '$ROOT_DIR/vendor/passkey-kit/contracts' && cargo build --target wasm32v1-none --release -p smart-wallet"
  run_cmd "cd '$ROOT_DIR' && cargo build --target wasm32v1-none --release -p test-policy"
  [[ -f "$SMART_WALLET_WASM" ]] || fatal "Smart wallet WASM not found at $SMART_WALLET_WASM"
  [[ -f "$TEST_POLICY_WASM" ]] || fatal "Test policy WASM not found at $TEST_POLICY_WASM"
}

# Deploy helper (direct deploy; constructor args supported after --)
deploy_wasm() {
  local wasm_path="$1"
  shift 1 || true
  local constructor_args=("$@")

  # Prefer explicit signing with key and source account as alias/public key to avoid CLI ambiguity
  local src="$DEPLOYER_ADDRESS"
  if [[ "$DEPLOYER_ADDRESS" =~ ^G[A-Z2-7]{55}$ ]]; then
    src="$RESOLVED_PUBLIC_KEY"
  fi

  local base_cmd=(
    "$CLI_BIN" contract deploy
    --wasm "$wasm_path"
    --network "$NETWORK"
    --rpc-url "$RPC_URL"
    --network-passphrase "$NETWORK_PASSPHRASE"
    --source-account "$src"
    --sign-with-key "$DEPLOYER_SECRET"
  )

  local fallback_cmd_secret=(
    "$CLI_BIN" contract deploy
    --wasm "$wasm_path"
    --network "$NETWORK"
    --rpc-url "$RPC_URL"
    --network-passphrase "$NETWORK_PASSPHRASE"
    --source-account "$DEPLOYER_SECRET"
  )

  if $IGNORE_CHECKS; then
    base_cmd+=(--ignore-checks)
    fallback_cmd_secret+=(--ignore-checks)
  fi
  if $VERBOSE; then
    base_cmd+=(--very-verbose --cost --no-cache)
    fallback_cmd_secret+=(--very-verbose --cost --no-cache)
  fi
  if ((${#constructor_args[@]} > 0)); then
    base_cmd+=("${constructor_args[@]}")
    fallback_cmd_secret+=("${constructor_args[@]}")
  fi

  if $DRY_RUN; then
    {
      printf '[DRY-RUN]'
      printf ' %q' "${base_cmd[@]}"
      printf '\n'
    } >&2
    echo "CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    return 0
  fi

  local output exit_code
  local contract_id=""
  local tried_secret_fallback=false
  local tried_upload=false
  while :; do
    local -a cmd=("${base_cmd[@]}")
    if $tried_secret_fallback; then
      cmd=("${fallback_cmd_secret[@]}")
      echo "[WARN] 'Missing Entry SignerKey' encountered. Retrying with source-account=SECRET fallback..." >&2
    fi

    if $VERBOSE; then
      {
        printf '[CLI]'
        printf ' %q' "${cmd[@]}"
        printf '\n'
      } >&2
    fi

    if ! output=$("${cmd[@]}" 2>&1); then
      exit_code=$?
    else
      exit_code=0
    fi
    echo "$output" >&2

    local clean_output
    clean_output=$(printf '%s\n' "$output" | sed -E 's/\x1b\[[0-9;]*m//g' | tr -d '\r')
    contract_id=$(printf '%s\n' "$clean_output" | grep -Eo 'C[A-Z0-9]{55}' | head -n1 || true)
    if [[ $exit_code -eq 0 && -n "$contract_id" ]]; then
      if [[ ! "$contract_id" =~ ^C[A-Z0-9]{55}$ ]]; then
        fatal "Deploy succeeded but produced unexpected contract ID: $contract_id"
      fi
      break
    fi

    if [[ "$output" == *"Missing Entry SignerKey"* ]] && ! $tried_secret_fallback; then
      tried_secret_fallback=true
      continue
    fi

    if [[ "$output" == *"Missing Entry SignerKey"* ]] && ! $tried_upload; then
      tried_upload=true
      tried_secret_fallback=false
      local upload_cmd=(
        "$CLI_BIN" contract upload
        --wasm "$wasm_path"
        --network "$NETWORK"
        --rpc-url "$RPC_URL"
        --network-passphrase "$NETWORK_PASSPHRASE"
        --source-account "$src"
        --sign-with-key "$DEPLOYER_SECRET"
      )
      if $IGNORE_CHECKS; then upload_cmd+=(--ignore-checks); fi
      if $VERBOSE; then upload_cmd+=(--very-verbose --cost --no-cache); fi

      if $VERBOSE; then
        {
          printf '[CLI]'
          printf ' %q' "${upload_cmd[@]}"
          printf '\n'
        } >&2
      fi
      local upload_out upload_exit
      if ! upload_out=$("${upload_cmd[@]}" 2>&1); then
        upload_exit=$?
      else
        upload_exit=0
      fi
      echo "$upload_out" >&2
      if [[ $upload_exit -ne 0 ]]; then
        fatal "Contract upload failed (exit $upload_exit). See CLI output above."
      fi
      local wasm_hash
      wasm_hash=$(echo "$upload_out" | grep -Eo '[0-9a-f]{64}' | head -n1 || true)
      if [[ -z "$wasm_hash" ]]; then
        fatal "Upload succeeded but no wasm hash found in output"
      fi

      base_cmd=(
        "$CLI_BIN" contract deploy
        --wasm-hash "$wasm_hash"
        --network "$NETWORK"
        --rpc-url "$RPC_URL"
        --network-passphrase "$NETWORK_PASSPHRASE"
        --source-account "$src"
        --sign-with-key "$DEPLOYER_SECRET"
      )
      fallback_cmd_secret=(
        "$CLI_BIN" contract deploy
        --wasm-hash "$wasm_hash"
        --network "$NETWORK"
        --rpc-url "$RPC_URL"
        --network-passphrase "$NETWORK_PASSPHRASE"
        --source-account "$DEPLOYER_SECRET"
      )
      if $IGNORE_CHECKS; then
        base_cmd+=(--ignore-checks)
        fallback_cmd_secret+=(--ignore-checks)
      fi
      if $VERBOSE; then
        base_cmd+=(--very-verbose --cost --no-cache)
        fallback_cmd_secret+=(--very-verbose --cost --no-cache)
      fi
      if ((${#constructor_args[@]} > 0)); then
        base_cmd+=("${constructor_args[@]}")
        fallback_cmd_secret+=("${constructor_args[@]}")
      fi
      continue
    fi

    fatal "Contract deploy failed (exit $exit_code). See CLI output above."
  done

  if [[ ! "$contract_id" =~ ^C[A-Z0-9]{55}$ ]]; then
    fatal "Failed to extract valid contract ID from CLI output"
  fi
  echo "$contract_id"
}

invoke_contract() {
  local contract_id="$1"
  local function="$2"
  shift 2
  local args=("$@")
  # Prefer explicit signing with key and source account as alias/public key to avoid CLI ambiguity
  local src="$DEPLOYER_ADDRESS"
  if [[ "$DEPLOYER_ADDRESS" =~ ^G[A-Z2-7]{55}$ ]]; then
    src="$RESOLVED_PUBLIC_KEY"
  fi
  local verbose_flags=""
  if $VERBOSE; then verbose_flags="--very-verbose --cost --no-cache"; fi
  # New CLI expects function name and args after `--`
  local cmd="$CLI_BIN contract invoke --id '$contract_id' --network '$NETWORK' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE' --source-account '$src' --sign-with-key '$DEPLOYER_SECRET' $verbose_flags -- '$function' ${args[*]}"
  if $DRY_RUN; then
    echo "[DRY-RUN] $cmd"
  else
    if $VERBOSE; then echo "[CLI] $cmd" >&2; fi
    eval "$cmd"
  fi
}

# Debug helpers
resolve_public_key() {
  local src="$1"
  if [[ "$src" =~ ^G[A-Z2-7]{55}$ ]]; then
    echo "$src"; return 0
  fi
  local pk
  pk=$(stellar keys public-key "$src" 2>/dev/null || true)
  echo "$pk"
}

print_debug_context() {
  if ! $VERBOSE; then return 0; fi
  local pk
  pk=$(resolve_public_key "$DEPLOYER_ADDRESS")
  info "Deployer alias/address: $DEPLOYER_ADDRESS"
  info "Resolved public key: ${pk:-<unresolved>}"
  info "Network: $NETWORK"
  info "RPC URL: $RPC_URL"
  info "Passphrase: $NETWORK_PASSPHRASE"
  if command -v stellar >/dev/null 2>&1; then
    echo "[CLI] $(stellar --version 2>/dev/null || echo unknown)" >&2
    echo "[CLI] keys ls:" >&2
    stellar keys ls | cat >&2 || true
  fi
  # Quick Horizon balance check on testnet
  if [[ "$NETWORK" == "testnet" && -n "$pk" ]]; then
    local hb
    hb=$(curl -s "https://horizon-testnet.stellar.org/accounts/$pk" | jq -r '.balances[]? | select(.asset_type=="native") | .balance' 2>/dev/null || true)
    if [[ -n "$hb" ]]; then
      info "Native XLM balance: $hb"
    fi
  fi
}

update_env_var() {
  local env_file="$1"
  local key="$2"
  local value="$3"
  
  if [[ ! -f "$env_file" ]]; then
    echo "$key=$value" > "$env_file"
    return
  fi
  
  if grep -q "^$key=" "$env_file"; then
    if $DRY_RUN; then
      echo "[DRY-RUN] sed -i 's|^$key=.*|$key=$value|' '$env_file'"
    else
      sed -i "s|^$key=.*|$key=$value|" "$env_file"
    fi
  else
    if $DRY_RUN; then
      echo "[DRY-RUN] echo '$key=$value' >> '$env_file'"
    else
      echo "$key=$value" >> "$env_file"
    fi
  fi
}

psql_upsert_system_contracts() {
  local factory_id="$1" registry_id="$2" policy_id="$3"
  local sql
  sql=$(cat <<SQL
DO \$\$
DECLARE
  existing_id uuid;
BEGIN
  SELECT id INTO existing_id FROM system_contracts LIMIT 1;
  IF existing_id IS NULL THEN
    INSERT INTO system_contracts (passkey_factory_id, passkey_registry_id, passkey_policy_id, kas_contract_id, sbt_contract_id)
    VALUES ('$factory_id', '$registry_id', '$policy_id', 'KAS_CONTRACT_PENDING', 'SBT_CONTRACT_PENDING');
  ELSE
    UPDATE system_contracts
       SET passkey_factory_id = '$factory_id',
           passkey_registry_id = '$registry_id',
           passkey_policy_id = '$policy_id',
           updated_at = NOW()
     WHERE id = existing_id;
  END IF;
END \$\$;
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
  print_debug_context
  ensure_deployer_key
  print_debug_context
  build_wasm

  # constructor admin は G... 形式の実アドレスへ正規化
  local constructor_admin_value="$POLICY_ADMIN"
  if [[ ! "$constructor_admin_value" =~ ^G[A-Z2-7]{55}$ ]]; then
    local resolved_admin
    resolved_admin=$(stellar keys public-key "$constructor_admin_value" 2>/dev/null || true)
    if [[ -n "$resolved_admin" ]]; then
      constructor_admin_value="$resolved_admin"
      info "Resolved policy admin alias '$POLICY_ADMIN' to $constructor_admin_value"
    else
      fatal "--policy-admin must be G-address or known key alias (got '$POLICY_ADMIN')"
    fi
  fi

  info "Deploying Test Policy"
  # CLI は deploy 時に __constructor を自動実行するため、ここで引数を渡す
  # 形式: -- <arg_name> <typed_value>
  TEST_POLICY_CONSTRUCTOR_ARGS=(
    "--"
    "--admin" "$constructor_admin_value"
    "--allowed_contracts" "[]"
    "--allowed_pairs" "[]"
  )
  TEST_POLICY_CONTRACT_ID=$(deploy_wasm "$TEST_POLICY_WASM" "${TEST_POLICY_CONSTRUCTOR_ARGS[@]}")
  info "Test Policy contract ID: $TEST_POLICY_CONTRACT_ID"
  if ! $DRY_RUN; then
    [[ "$TEST_POLICY_CONTRACT_ID" =~ ^C[A-Z0-9]{55}$ ]] || fatal "Invalid Test Policy contract ID: $TEST_POLICY_CONTRACT_ID"
  fi

  info "Deploying Smart Wallet (no constructor)"
  local policy_signer_json
  policy_signer_json=$(printf 'json:{"tag":"Policy","values":["%s",{"tag":"None"},{"tag":"None"},{"tag":"Persistent"}]}' "$TEST_POLICY_CONTRACT_ID")
  SMART_WALLET_CONSTRUCTOR_ARGS=(
    "--"
    "--signer" "$policy_signer_json"
  )
  SMART_WALLET_CONTRACT_ID=$(deploy_wasm "$SMART_WALLET_WASM" "${SMART_WALLET_CONSTRUCTOR_ARGS[@]}")
  info "Smart Wallet contract ID: $SMART_WALLET_CONTRACT_ID"
  if ! $DRY_RUN; then
    [[ "$SMART_WALLET_CONTRACT_ID" =~ ^C[A-Z0-9]{55}$ ]] || fatal "Invalid Smart Wallet contract ID: $SMART_WALLET_CONTRACT_ID"
  fi

  # For now, we'll use the Smart Wallet as the Factory
  # In a full implementation, we'd deploy a separate Factory contract
  FACTORY_CONTRACT_ID="$SMART_WALLET_CONTRACT_ID"
  
  # Registry is conceptual in this implementation
  # We'll use a placeholder for now
  REGISTRY_CONTRACT_ID="REGISTRY_PLACEHOLDER"

  info "Updating environment file: $ENV_FILE"
  update_env_var "$ENV_FILE" "PASSKEY_FACTORY_CONTRACT_ID" "$FACTORY_CONTRACT_ID"
  update_env_var "$ENV_FILE" "PASSKEY_REGISTRY_CONTRACT_ID" "$REGISTRY_CONTRACT_ID"
  update_env_var "$ENV_FILE" "PASSKEY_POLICY_CONTRACT_ID" "$TEST_POLICY_CONTRACT_ID"
  update_env_var "$ENV_FILE" "PASSKEY_SMART_WALLET_CONTRACT_ID" "$SMART_WALLET_CONTRACT_ID"
  update_env_var "$ENV_FILE" "PASSKEY_NETWORK" "$NETWORK"

  if $UPDATE_SYSTEM_CONTRACTS; then
    psql_upsert_system_contracts "$FACTORY_CONTRACT_ID" "$REGISTRY_CONTRACT_ID" "$TEST_POLICY_CONTRACT_ID"
  fi

  cat <<JSON
{
  "factory_contract_id": "$FACTORY_CONTRACT_ID",
  "registry_contract_id": "$REGISTRY_CONTRACT_ID",
  "policy_contract_id": "$TEST_POLICY_CONTRACT_ID",
  "smart_wallet_contract_id": "$SMART_WALLET_CONTRACT_ID",
  "env_file": "$ENV_FILE",
  "network": {
    "name": "$NETWORK",
    "rpc_url": "$RPC_URL"
  }
}
JSON

  info "Deployment complete"
}

main "$@"
