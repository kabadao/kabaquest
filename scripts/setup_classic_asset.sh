#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT_NAME="$(basename "$0")"

DEFAULT_NETWORK="testnet"
DEFAULT_RPC_URL="https://soroban-testnet.stellar.org"
DEFAULT_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
DEFAULT_ENV_FILE="$ROOT_DIR/.env.local"

print_usage() {
  cat <<USAGE
Usage: $SCRIPT_NAME [options]

Required:
  --asset-code <code>             Asset code (e.g., KAS)
  --issuer-secret <S...>          Issuer account secret
  --issuer-address <G...>         Issuer account address
  --treasury-secret <S...>        Treasury/Distributor secret
  --treasury-address <G...>       Treasury/Distributor address

Optional:
  --amount <decimal>              Initial payment amount from Issuer to Treasury (default: 20000)
  --sponsored-trustline           Create trustline with Begin/End Sponsoring sandwich (sponsor=issuer)
  --lock-issuer                   Set masterWeight=0 on issuer (IRREVERSIBLE; use with caution)
  --no-deploy-sac                 Skip deploying the SAC contract (default: deploy)
  --derive-sac                    Derive SAC contractId and write to env (default: true)
  --env-file <path>               Env file to update (default: $DEFAULT_ENV_FILE)
  --network <name>                Stellar network (default: $DEFAULT_NETWORK)
  --rpc-url <url>                 RPC URL (default: $DEFAULT_RPC_URL)
  --network-passphrase <text>     Network passphrase (default: "$DEFAULT_NETWORK_PASSPHRASE")
  --execute                       Actually run CLI commands (default: dry-run)
  --dry-run                       Print commands without executing (default)
  --help                          Show help and exit

Notes:
  - This script uses 'stellar' CLI high-level and tx build commands. Syntax may vary by CLI version.
  - In dry-run, exact commands are printed so you can verify before execution.
USAGE
}

fatal() { echo "[ERROR] $*" >&2; exit 1; }
info() { echo "[INFO] $*" >&2; }
warn() { echo "[WARN] $*" >&2; }
require_cmd() { command -v "$1" >/dev/null 2>&1 || fatal "Required command '$1' not found"; }

require_cmd stellar
require_cmd python3
require_cmd curl

# Defaults
ASSET_CODE=""
ISSUER_SECRET=""
ISSUER_ADDRESS=""
TREASURY_SECRET=""
TREASURY_ADDRESS=""
AMOUNT_DEC="20000"
SPONSORED=false
LOCK_ISSUER=false
DERIVE_SAC=true
DEPLOY_SAC=true
ENV_FILE="$DEFAULT_ENV_FILE"
NETWORK="$DEFAULT_NETWORK"
RPC_URL="$DEFAULT_RPC_URL"
NETWORK_PASSPHRASE="$DEFAULT_NETWORK_PASSPHRASE"
EXECUTE=false
AUTOFUND=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --asset-code) ASSET_CODE="${2:-}"; shift 2 ;;
    --issuer-secret) ISSUER_SECRET="${2:-}"; shift 2 ;;
    --issuer-address) ISSUER_ADDRESS="${2:-}"; shift 2 ;;
    --treasury-secret) TREASURY_SECRET="${2:-}"; shift 2 ;;
    --treasury-address) TREASURY_ADDRESS="${2:-}"; shift 2 ;;
    --amount) AMOUNT_DEC="${2:-}"; shift 2 ;;
    --sponsored-trustline) SPONSORED=true; shift 1 ;;
    --lock-issuer) LOCK_ISSUER=true; shift 1 ;;
    --no-deploy-sac) DEPLOY_SAC=false; shift 1 ;;
    --derive-sac) DERIVE_SAC=true; shift 1 ;;
    --no-derive-sac) DERIVE_SAC=false; shift 1 ;;
    --env-file) ENV_FILE="${2:-}"; shift 2 ;;
    --network) NETWORK="${2:-}"; shift 2 ;;
    --rpc-url) RPC_URL="${2:-}"; shift 2 ;;
    --network-passphrase) NETWORK_PASSPHRASE="${2:-}"; shift 2 ;;
    --execute) EXECUTE=true; shift 1 ;;
    --dry-run) EXECUTE=false; shift 1 ;;
    --autofund) AUTOFUND=true; shift 1 ;;
    --help|-h) print_usage; exit 0 ;;
    *) fatal "Unknown argument: $1" ;;
  esac
done

[[ -n "$ASSET_CODE" ]] || fatal "--asset-code is required"
[[ -n "$ISSUER_SECRET" ]] || fatal "--issuer-secret is required"
[[ -n "$ISSUER_ADDRESS" ]] || fatal "--issuer-address is required"
[[ -n "$TREASURY_SECRET" ]] || fatal "--treasury-secret is required"
[[ -n "$TREASURY_ADDRESS" ]] || fatal "--treasury-address is required"

[[ "$ISSUER_ADDRESS" =~ ^G[A-Z2-7]{55}$ ]] || fatal "Invalid issuer address"
[[ "$TREASURY_ADDRESS" =~ ^G[A-Z2-7]{55}$ ]] || fatal "Invalid treasury address"
[[ "$ISSUER_SECRET" =~ ^S[A-Z2-7]{55}$ ]] || fatal "Invalid issuer secret"
[[ "$TREASURY_SECRET" =~ ^S[A-Z2-7]{55}$ ]] || fatal "Invalid treasury secret"

asset_ref() { echo "$ASSET_CODE:$ISSUER_ADDRESS"; }

decimal_to_stroops() {
  python3 - "$1" <<'PY'
import decimal, sys
val = decimal.Decimal(sys.argv[1])
scale = decimal.Decimal('1e7')
print(int((val*scale).to_integral_value(rounding=decimal.ROUND_HALF_UP)))
PY
}

AMOUNT_MIN="$(decimal_to_stroops "$AMOUNT_DEC")"

run() {
  if $EXECUTE; then
    echo "[EXEC] $*" >&2
    eval "$*"
  else
    echo "[DRY-RUN] $*"
  fi
}

account_exists() {
  local addr="$1"
  local horizon="https://horizon-testnet.stellar.org"
  [[ "$NETWORK" == "mainnet" ]] && horizon="https://horizon.stellar.org"
  curl -sf "$horizon/accounts/$addr" >/dev/null 2>&1
}

ensure_funded() {
  local name="$1" addr="$2"
  if account_exists "$addr"; then return 0; fi
  if [[ "$NETWORK" == "testnet" && $AUTOFUND == true ]]; then
    warn "$name account not found on $NETWORK. Trying Friendbot autofund..."
    curl -fsSL "https://friendbot.stellar.org/?addr=$addr" >/dev/null 2>&1 || true
    sleep 1
  fi
  if ! account_exists "$addr"; then
    if $EXECUTE; then
      fatal "$name account not found on $NETWORK. Fund it first: https://friendbot.stellar.org/?addr=$addr"
    else
      warn "$name account not found on $NETWORK. (dry-run) Fund it: https://friendbot.stellar.org/?addr=$addr"
    fi
  fi
}

update_env_var() {
  local file="$1" key="$2" value="$3"; local tmp; tmp="$(mktemp)"
  if [[ -f "$file" ]]; then
    if grep -q "^$key=" "$file"; then sed "s|^$key=.*|$key=$value|" "$file" >"$tmp"; else cat "$file" >"$tmp"; echo "$key=$value" >>"$tmp"; fi
  else
    local ts; ts=$(date -u +"%Y-%m-%dT%H:%M:%SZ"); echo "# Generated by $SCRIPT_NAME on $ts" >"$tmp"; echo "$key=$value" >>"$tmp"
  fi
  mv "$tmp" "$file"
}

info "Step 1: Ensure trustline (treasury -> $(asset_ref))"
info "Mode: $([[ $EXECUTE == true ]] && echo execute || echo dry-run)"
ensure_funded "Treasury" "$TREASURY_ADDRESS"
ensure_funded "Issuer" "$ISSUER_ADDRESS"
if $SPONSORED; then
  info "Sponsored trustline not available via 'tx new' shortcuts. Falling back to standard trustline (requires reserves)."
fi
run "stellar tx new change-trust --source-account '$TREASURY_ADDRESS' --line '$(asset_ref)' \
  --sign-with-key '$TREASURY_SECRET' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE' --network '$NETWORK'"

info "Step 2: Initial payment from issuer to treasury"
run "stellar tx new payment --source-account '$ISSUER_ADDRESS' --destination '$TREASURY_ADDRESS' --asset '$(asset_ref)' --amount '$AMOUNT_MIN' \
  --sign-with-key '$ISSUER_SECRET' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE' --network '$NETWORK'"

if $DEPLOY_SAC; then
  info "Step 3: Deploy SAC contract to Soroban"
  run "stellar contract asset deploy --asset '$(asset_ref)' --network '$NETWORK' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE' --source-account '$ISSUER_ADDRESS' --sign-with-key '$ISSUER_SECRET'"
else
  info "Step 3: Skip SAC deploy (--no-deploy-sac specified)"
fi

if $LOCK_ISSUER; then
  info "Step 4: Lock issuer (masterWeight=0) — IRREVERSIBLE"
  run "stellar tx new set-options --source-account '$ISSUER_ADDRESS' --master-weight 0 \
    --sign-with-key '$ISSUER_SECRET' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE' --network '$NETWORK'"
else
  info "Step 4: Skip issuer lock (use --lock-issuer to enable)"
fi

SAC_ID=""
if $DERIVE_SAC; then
  info "Step 5: Derive SAC contractId"
  if $EXECUTE; then
    out=$(stellar contract id asset --asset "$(asset_ref)" --network "$NETWORK" --rpc-url "$RPC_URL" --network-passphrase "$NETWORK_PASSPHRASE" 2>&1 || true)
    SAC_ID=$(echo "$out" | grep -Eo 'C[A-Z0-9]{55}' | head -n1 || true)
    if [[ -z "$SAC_ID" ]]; then
      warn "Failed to derive SAC ID via CLI. Output: $out"
    fi
  else
    echo "[DRY-RUN] stellar contract id asset --asset '$(asset_ref)' --network '$NETWORK' --rpc-url '$RPC_URL' --network-passphrase '$NETWORK_PASSPHRASE'" >&2
    SAC_ID="CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
  fi
  if [[ -n "$SAC_ID" ]]; then
    update_env_var "$ENV_FILE" "KAS_ASSET_CODE" "$ASSET_CODE"
    update_env_var "$ENV_FILE" "KAS_ASSET_ISSUER" "$ISSUER_ADDRESS"
    update_env_var "$ENV_FILE" "KAS_SAC_ID" "$SAC_ID"
    update_env_var "$ENV_FILE" "KAS_CONTRACT_ID" "$SAC_ID"
    info "Updated $ENV_FILE with KAS_* (SAC_ID=$SAC_ID)"
  else
    warn "Failed to derive SAC ID; env not updated"
  fi
else
  info "Step 5: Skip SAC ID derivation (--no-derive-sac specified)"
fi

cat <<JSON
{
  "asset": "$(asset_ref)",
  "treasury": "$TREASURY_ADDRESS",
  "amount": "$AMOUNT_DEC",
  "sponsored_trustline": $SPONSORED,
  "issuer_locked": $LOCK_ISSUER,
  "sac_id": "${SAC_ID:-}"
}
JSON
