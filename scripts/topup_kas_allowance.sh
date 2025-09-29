#!/bin/bash

# KAS トークンのアローワンス補充スクリプト
# 使用方法: ./topup_kas_allowance.sh

set -e

# 環境変数の設定（.env から読み込み）
if [ -f .env ]; then
    export $(grep -v '^#' .env | xargs)
fi

# 必須環境変数の確認
required_vars=(
    "KAS_TOKEN_CONTRACT_ID"
    "KAS_TREASURY_ADDRESS" 
    "KAS_CONTROLLER_CONTRACT_ID"
)

for var in "${required_vars[@]}"; do
    if [ -z "${!var}" ]; then
        echo "Error: $var is not set"
        exit 1
    fi
done

# ネットワーク設定
NETWORK=${KAS_NETWORK:-testnet}
RPC_URL=${KAS_RPC_URL:-https://soroban-testnet.stellar.org}
NETWORK_PASSPHRASE=${KAS_NETWORK_PASSPHRASE:-"Test SDF Network ; September 2015"}

# 署名者（エイリアス優先。未指定ならデフォルトで `kas_treasury` を利用し、fallback で秘密鍵）
if [ -n "${KAS_TREASURY_IDENTITY:-}" ]; then
    TREASURY_IDENTITY="$KAS_TREASURY_IDENTITY"
elif [ -n "${KAS_TREASURY_ALIAS:-}" ]; then
    TREASURY_IDENTITY="$KAS_TREASURY_ALIAS"
elif [ -n "${KAS_TREASURY_SECRET:-}" ]; then
    TREASURY_IDENTITY="$KAS_TREASURY_SECRET"
else
    TREASURY_IDENTITY="kas_treasury"
fi

if [[ "$TREASURY_IDENTITY" == S* ]]; then
    TREASURY_IDENTITY_DISPLAY="<KAS_TREASURY_SECRET>"
else
    TREASURY_IDENTITY_DISPLAY="$TREASURY_IDENTITY"
fi

if [[ "$TREASURY_IDENTITY" == "kas_treasury" ]]; then
    echo "Using default alias: kas_treasury"
elif [[ "$TREASURY_IDENTITY_DISPLAY" != "<KAS_TREASURY_SECRET>" ]]; then
    echo "Using treasury signer alias: $TREASURY_IDENTITY_DISPLAY"
fi

# アローワンス設定（デフォルト: 300 KAS = 10人分 × 30 KAS）
ALLOWANCE_KAS=${1:-300}
ALLOWANCE_MINIMAL=$((ALLOWANCE_KAS * 10000000))  # 7桁小数

# 期限設定（デフォルト: 1ヶ月分）
EXPIRATION_DAYS=${2:-30}
EXPIRATION_LEDGERS=$((EXPIRATION_DAYS * 24 * 60 * 60 / 5))  # 約5秒/レジャー

echo "=== KAS アローワンス補充スクリプト ==="
echo "トークンコントラクト: $KAS_TOKEN_CONTRACT_ID"
echo "トレジャリー: $KAS_TREASURY_ADDRESS"
echo "コントローラー: $KAS_CONTROLLER_CONTRACT_ID"
echo "アローワンス量: $ALLOWANCE_KAS KAS ($ALLOWANCE_MINIMAL 最小単位)"
echo "期限: $EXPIRATION_DAYS 日 (約 $EXPIRATION_LEDGERS レジャー)"
echo ""

# 現在のレジャー番号を取得
echo "現在のレジャー番号を取得中..."
CURRENT_LEDGER=$(stellar ledger latest --network $NETWORK --rpc-url $RPC_URL | grep "Sequence:" | awk '{print $2}')
EXPIRATION_LEDGER=$((CURRENT_LEDGER + EXPIRATION_LEDGERS))

echo "現在のレジャー: $CURRENT_LEDGER"
echo "失効レジャー: $EXPIRATION_LEDGER"
echo ""

# 現在のアローワンスを確認
echo "現在のアローワンスを確認中..."
CURRENT_ALLOWANCE=$(stellar contract invoke \
    --id $KAS_TOKEN_CONTRACT_ID \
    --network $NETWORK \
    --rpc-url $RPC_URL \
    --network-passphrase "$NETWORK_PASSPHRASE" \
    --source-account "$TREASURY_IDENTITY" \
    --sign-with-key "$TREASURY_IDENTITY" \
    -- \
    allowance \
    --from $KAS_TREASURY_ADDRESS \
    --spender $KAS_CONTROLLER_CONTRACT_ID 2>/dev/null | grep -o '[0-9]\+' | tail -1)

if [ -n "$CURRENT_ALLOWANCE" ]; then
    CURRENT_ALLOWANCE_KAS=$((CURRENT_ALLOWANCE / 10000000))
    echo "現在のアローワンス: $CURRENT_ALLOWANCE_KAS KAS ($CURRENT_ALLOWANCE 最小単位)"
else
    echo "現在のアローワンス: 0 KAS"
fi
echo ""

# アローワンス設定の実行
echo "アローワンスを設定中..."
echo "コマンド実行:"
echo "stellar contract invoke \\"
echo "  --id $KAS_TOKEN_CONTRACT_ID \\"
echo "  --network $NETWORK \\"
echo "  --rpc-url $RPC_URL \\"
echo "  --network-passphrase \"$NETWORK_PASSPHRASE\" \\"
echo "  --source-account $TREASURY_IDENTITY_DISPLAY \\"
echo "  --sign-with-key $TREASURY_IDENTITY_DISPLAY \\"
echo "  -- \\"
echo "  approve \\"
echo "  --from $KAS_TREASURY_ADDRESS \\"
echo "  --spender $KAS_CONTROLLER_CONTRACT_ID \\"
echo "  --amount $ALLOWANCE_MINIMAL \\"
echo "  --expiration_ledger $EXPIRATION_LEDGER"
echo ""

stellar contract invoke \
    --id $KAS_TOKEN_CONTRACT_ID \
    --network $NETWORK \
    --rpc-url $RPC_URL \
    --network-passphrase "$NETWORK_PASSPHRASE" \
    --source-account "$TREASURY_IDENTITY" \
    --sign-with-key "$TREASURY_IDENTITY" \
    -- \
    approve \
    --from $KAS_TREASURY_ADDRESS \
    --spender $KAS_CONTROLLER_CONTRACT_ID \
    --amount $ALLOWANCE_MINIMAL \
    --expiration_ledger $EXPIRATION_LEDGER

echo ""
echo "✅ アローワンス設定完了!"
echo "設定量: $ALLOWANCE_KAS KAS"
echo "失効予定: レジャー $EXPIRATION_LEDGER (約 $EXPIRATION_DAYS 日後)"
echo ""
echo "管理画面から KAS 配布を試してください。"
