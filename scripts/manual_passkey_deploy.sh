#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT_NAME="$(basename "$0")"
CLI_BIN="stellar"

LIB_DIR="$ROOT_DIR/scripts/lib"
# shellcheck source=lib/env_utils.sh
source "$LIB_DIR/env_utils.sh"

DEFAULT_NETWORK="testnet"
DEFAULT_RPC_URL="https://soroban-testnet.stellar.org"
DEFAULT_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
DEFAULT_ENV_FILE="$ROOT_DIR/.env.local"
DEFAULT_SUMMARY_FILE="$ROOT_DIR/deployments/manual_passkey_summary.json"
DEFAULT_SMART_WALLET_WASM="$ROOT_DIR/vendor/passkey-kit/contracts/target/wasm32v1-none/release/smart_wallet.wasm"
DEFAULT_POLICY_WASM="$ROOT_DIR/target/wasm32v1-none/release/test_policy.wasm"

info() { printf '[INFO] %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*" >&2; }
error() { printf '[ERROR] %s\n' "$*" >&2; }
fatal() { error "$*"; exit 1; }

cleanup_on_exit() {
  local status=$?
  if [[ $status -ne 0 && -n "${__ENV_BACKUP_PATH:-}" ]]; then
    warn "Restoring ${__ENV_TARGET:-} from backup"
    env_utils::restore_env "${__ENV_TARGET}" "${__ENV_BACKUP_PATH}"
  fi
}

print_usage() {
  cat <<USAGE
Usage: $SCRIPT_NAME [options]

Options:
  --smart-wallet-wasm <path>   Path to smart_wallet.wasm (default: $DEFAULT_SMART_WALLET_WASM)
  --policy-wasm <path>         Path to test_policy.wasm (default: $DEFAULT_POLICY_WASM)
  --policy-admin <G...>        G-address used for policy constructor admin (required unless --reuse-policy-id)
  --source-account <alias|G>   Source account or alias for CLI commands (default: deployer)
  --sign-with-key <S...>       Secret seed for CLI signing (optional)
  --network <name>             Stellar network (default: $DEFAULT_NETWORK)
  --rpc-url <url>              RPC URL (default: $DEFAULT_RPC_URL)
  --network-passphrase <text>  Network passphrase (default: $DEFAULT_NETWORK_PASSPHRASE)
  --env-file <path>            Environment file to update (default: $DEFAULT_ENV_FILE)
  --summary-file <path>        JSON summary output (default: $DEFAULT_SUMMARY_FILE)
  --reuse-policy-id <C...>     Skip policy deploy and reuse existing contract ID
  --reuse-wallet-id <C...>     Skip wallet deploy and reuse existing contract ID
  --reuse-wallet-hash <hex>    Reuse existing smart wallet WASM hash
  --only-policy                Only deploy policy contract
  --only-wallet                Only deploy smart wallet contract (requires policy ID/hash)
  --help                       Show this help message
USAGE
}

strip_ansi() {
  perl -pe 's/\e\[[0-9;]*m//g'
}

run_cli() {
  local -a cmd=("$@")
  info "Running: ${cmd[*]}"
  if ! output="$("${cmd[@]}" 2>&1)"; then
    echo "$output" >&2
    fatal "Command failed: ${cmd[*]}"
  fi
  echo "$output"
}

extract_wasm_hash() {
  local output="$1"
  local hash
  hash=$(echo "$output" | strip_ansi | grep -Eo '[0-9a-f]{64}' | tail -n1 || true)
  [[ -n "$hash" ]] || fatal "Failed to extract WASM hash from CLI output"
  echo "$hash"
}

extract_contract_id() {
  local output="$1"
  local cid
  cid=$(echo "$output" | strip_ansi | grep -Eo 'C[A-Z0-9]{55}' | head -n1 || true)
  [[ -n "$cid" ]] || fatal "Failed to extract contract ID from CLI output"
  echo "$cid"
}

resolve_policy_signer() {
  local policy_id="$1"
  printf 'json:{"tag":"Policy","values":["%s",{"tag":"None"},{"tag":"None"},{"tag":"Persistent"}]}' "$policy_id"
}

main() {
  local smart_wallet_wasm="$DEFAULT_SMART_WALLET_WASM"
  local policy_wasm="$DEFAULT_POLICY_WASM"
  local policy_admin=""
  local source_account="deployer"
  local sign_with_key=""
  local network="$DEFAULT_NETWORK"
  local rpc_url="$DEFAULT_RPC_URL"
  local network_passphrase="$DEFAULT_NETWORK_PASSPHRASE"
  local env_file="$DEFAULT_ENV_FILE"
  local summary_file="$DEFAULT_SUMMARY_FILE"
  local reuse_policy_id=""
  local reuse_wallet_id=""
  local reuse_wallet_hash=""
  local only_policy=false
  local only_wallet=false

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --smart-wallet-wasm) smart_wallet_wasm="$2"; shift 2 ;;
      --policy-wasm) policy_wasm="$2"; shift 2 ;;
      --policy-admin) policy_admin="$2"; shift 2 ;;
      --source-account) source_account="$2"; shift 2 ;;
      --sign-with-key) sign_with_key="$2"; shift 2 ;;
      --network) network="$2"; shift 2 ;;
      --rpc-url) rpc_url="$2"; shift 2 ;;
      --network-passphrase) network_passphrase="$2"; shift 2 ;;
      --env-file) env_file="$2"; shift 2 ;;
      --summary-file) summary_file="$2"; shift 2 ;;
      --reuse-policy-id) reuse_policy_id="$2"; shift 2 ;;
      --reuse-wallet-id) reuse_wallet_id="$2"; shift 2 ;;
      --reuse-wallet-hash) reuse_wallet_hash="$2"; shift 2 ;;
      --only-policy) only_policy=true; shift ;;
      --only-wallet) only_wallet=true; shift ;;
      --help) print_usage; exit 0 ;;
      *) fatal "Unknown option: $1" ;;
    esac
  done

  if ! command -v "$CLI_BIN" >/dev/null 2>&1; then
    fatal "stellar CLI not found in PATH"
  fi

  if $only_policy && $only_wallet; then
    fatal "Cannot set both --only-policy and --only-wallet"
  fi

  local backup_path
  backup_path="$(env_utils::backup_env "$env_file")"
  if [[ -n "$backup_path" ]]; then
    info "Backed up $env_file to $backup_path"
  else
    info "No existing $env_file; a new one will be created"
  fi

  __ENV_TARGET="$env_file"
  __ENV_BACKUP_PATH="$backup_path"
  trap cleanup_on_exit EXIT

  local policy_contract_id="$reuse_policy_id"
  local wallet_wasm_hash="$reuse_wallet_hash"
  local wallet_contract_id="$reuse_wallet_id"

  if ! $only_wallet && [[ -z "$policy_contract_id" ]]; then
    [[ -n "$policy_admin" ]] || fatal "--policy-admin is required when deploying the policy"
    [[ -f "$policy_wasm" ]] || fatal "Policy WASM not found at $policy_wasm"
    info "Uploading policy WASM"
    local -a upload_policy_cmd
    mapfile -t upload_policy_cmd < <(
      printf '%s\n' \
        "$CLI_BIN" "contract" "upload" \
        "--wasm" "$policy_wasm" \
        "--network" "$network" \
        "--rpc-url" "$rpc_url" \
        "--network-passphrase" "$network_passphrase" \
        "--source-account" "$source_account"
    )
    if [[ -n "$sign_with_key" ]]; then
      upload_policy_cmd+=("--sign-with-key" "$sign_with_key")
    fi
    run_cli "${upload_policy_cmd[@]}"
    info "Deploying policy"
    local -a deploy_policy_cmd
    mapfile -t deploy_policy_cmd < <(
      printf '%s\n' \
        "$CLI_BIN" "contract" "deploy" \
        "--wasm" "$policy_wasm" \
        "--network" "$network" \
        "--rpc-url" "$rpc_url" \
        "--network-passphrase" "$network_passphrase" \
        "--source-account" "$source_account"
    )
    if [[ -n "$sign_with_key" ]]; then
      deploy_policy_cmd+=("--sign-with-key" "$sign_with_key")
    fi
    deploy_policy_cmd+=("--" "--admin" "address:$policy_admin" "--allowed_contracts" "vec[]" "--allowed_pairs" "vec[]")
    policy_output=$(run_cli "${deploy_policy_cmd[@]}")
    policy_contract_id="$(extract_contract_id "$policy_output")"
    info "Policy contract ID: $policy_contract_id"
  else
    info "Skipping policy deployment"
  fi

  if [[ -z "$policy_contract_id" ]]; then
    fatal "Policy contract ID is required. Provide --reuse-policy-id when using --only-wallet"
  fi

  if ! $only_policy && [[ -z "$wallet_wasm_hash" ]]; then
    [[ -f "$smart_wallet_wasm" ]] || fatal "Smart wallet WASM not found at $smart_wallet_wasm"
    info "Uploading smart wallet WASM"
    local -a upload_wallet_cmd
    mapfile -t upload_wallet_cmd < <(
      printf '%s\n' \
        "$CLI_BIN" "contract" "upload" \
        "--wasm" "$smart_wallet_wasm" \
        "--network" "$network" \
        "--rpc-url" "$rpc_url" \
        "--network-passphrase" "$network_passphrase" \
        "--source-account" "$source_account"
    )
    if [[ -n "$sign_with_key" ]]; then
      upload_wallet_cmd+=("--sign-with-key" "$sign_with_key")
    fi
    upload_output=$(run_cli "${upload_wallet_cmd[@]}")
    wallet_wasm_hash="$(extract_wasm_hash "$upload_output")"
    info "Smart wallet WASM hash: $wallet_wasm_hash"
  fi

  if ! $only_policy && [[ -z "$wallet_contract_id" ]]; then
    signer_json=$(resolve_policy_signer "$policy_contract_id")
    info "Deploying smart wallet"
    local -a deploy_wallet_cmd
    mapfile -t deploy_wallet_cmd < <(
      printf '%s\n' \
        "$CLI_BIN" "contract" "deploy" \
        "--wasm-hash" "$wallet_wasm_hash" \
        "--network" "$network" \
        "--rpc-url" "$rpc_url" \
        "--network-passphrase" "$network_passphrase" \
        "--source-account" "$source_account"
    )
    if [[ -n "$sign_with_key" ]]; then
      deploy_wallet_cmd+=("--sign-with-key" "$sign_with_key")
    fi
    deploy_wallet_cmd+=("--" "--signer" "$signer_json")
    wallet_output=$(run_cli "${deploy_wallet_cmd[@]}")
    wallet_contract_id="$(extract_contract_id "$wallet_output")"
    info "Smart wallet contract ID: $wallet_contract_id"
  elif ! $only_policy; then
    info "Using existing smart wallet contract ID: $wallet_contract_id"
  fi

  env_utils::set_env_var "$env_file" "PASSKEY_POLICY_CONTRACT_ID" "$policy_contract_id"
  if [[ -n "$wallet_wasm_hash" ]]; then
    env_utils::set_env_var "$env_file" "PASSKEY_SMART_WALLET_WASM_HASH" "$wallet_wasm_hash"
  fi
  if [[ -n "$wallet_contract_id" ]]; then
    env_utils::set_env_var "$env_file" "PASSKEY_SMART_WALLET_CONTRACT_ID" "$wallet_contract_id"
    env_utils::set_env_var "$env_file" "PASSKEY_FACTORY_CONTRACT_ID" "$wallet_contract_id"
  fi

  local summary_json
  summary_json=$(python3 - "$wallet_wasm_hash" "$wallet_contract_id" "$policy_contract_id" "$wallet_contract_id" "$env_file" "$network" "$rpc_url" <<'PY'
import json, sys
payload = {
    "walletWasmHash": sys.argv[1] or None,
    "smartWalletContractId": sys.argv[2] or None,
    "policyContractId": sys.argv[3] or None,
    "factoryContractId": sys.argv[4] or None,
    "envFile": sys.argv[5],
    "network": {
        "name": sys.argv[6],
        "rpc_url": sys.argv[7]
    }
}
print(json.dumps(payload))
PY
)

  env_utils::write_json_summary "$summary_file" "$summary_json"
  info "Summary written to $summary_file"
  info "Manual passkey deployment completed"
  trap - EXIT
  __ENV_BACKUP_PATH=""
}

main "$@"
