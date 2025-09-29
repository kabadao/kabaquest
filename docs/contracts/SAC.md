# Stellar Asset Contract (SAC) CLI コマンド集

最終更新: 2025-09-25

SAC (Stellar Asset Contract) はクラシック資産を SEP-41 インターフェースで操作するためのブリッジです。本書は資産固有の仕様に依存しない共通 CLI コマンドをまとめたハンドブックです。

## 1. 前提条件

- Stellar CLI 23.9 以降 (`stellar --version` で確認)。
- RPC: `https://soroban-testnet.stellar.org`（mainnet では適宜差し替え）。
- ネットワークパスフレーズ: testnet は `Test SDF Network ; September 2015`、mainnet は `Public Global Stellar Network ; September 2015`。
- 署名に利用する鍵は `stellar keys add` でエイリアス登録済み、または一時的にシード (`S...`) を CLI に渡せる状態。

## 2. 便利な変数テンプレート

| 変数名                        | 説明                                                             |
| ----------------------------- | ---------------------------------------------------------------- |
| `SAC_ID`                      | `stellar contract id asset` で取得したコントラクト ID (`C...`)   |
| `ASSET_CODE` / `ASSET_ISSUER` | クラシック資産の識別子 (`KAS:GISSUER...` など)                   |
| `TREASURY_ADDR`               | 資産を保有し、allowance を発行するアカウント (G...)              |
| `TREASURY_KEY`                | Treasury 用の署名（`stellar keys` エイリアスまたはシード）       |
| `SPENDER`                     | allowance を与える先（例: コントローラ/ファクトリの C...）       |
| `PARTICIPANT`                 | ユーザー / コントラクトウォレットなどの送金先 (G... または C...) |
| `NETWORK`                     | `testnet` / `pubnet`                                             |
| `RPC_URL`                     | Soroban RPC エンドポイント                                       |

## 3. 下準備ワンライナー

```bash
# UUID を 16 byte HEX (0x 付き) へ変換
EVENT_HEX=$(echo "$EVENT_ID" | tr -d '-' | tr '[:upper:]' '[:lower:]')

# 有効期限レジャー: 最新 + 25,000 (約 7 日)
EXP_LEDGER=$(curl -sSf -H 'Content-Type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' "$RPC_URL" \
  | jq -r '.result.sequence + 25000')

# Stroop 変換 (例: 30 KAS → 300000000)
kas_to_stroop() {
  python3 -c 'import decimal, sys; print(int(decimal.Decimal(sys.argv[1]) * decimal.Decimal("1e7")))' "$1"
}
```

## 4. ユースケース別コマンド

### UC-01 SAC コントラクト ID を取得する

```bash
stellar contract id asset \
  --asset "${ASSET_CODE}:${ASSET_ISSUER}" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015"
```

出力された `C...` が SAC のコントラクト ID。`KAS_CONTRACT_ID` / `SAC_ID` として環境変数に保持する。

### UC-02 Allowance を設定・更新する (`approve`)

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$TREASURY_KEY" \
  --sign-with-key "$TREASURY_KEY" \
  -- approve \
  --from address:"$TREASURY_ADDR" \
  --spender address:"$SPENDER" \
  --amount i128:90000000000 \
  --expiration_ledger u32:$EXP_LEDGER
```

- `--amount` は stroop。30 KAS → `300000000`。
- `--expiration_ledger` を 0 にすると期限無し。イベント期間や運用方針に合わせてバッファを調整する。
- すでに allowance がある場合でも同コマンドで合計額と期限を上書きできる。

### UC-03 Allowance を解除する

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$TREASURY_KEY" \
  --sign-with-key "$TREASURY_KEY" \
  -- approve \
  --from address:"$TREASURY_ADDR" \
  --spender address:"$SPENDER" \
  --amount i128:0 \
  --expiration_ledger u32:0
```

許可額を 0 にすることで瞬時に代理送金を停止できる。

### UC-04 Allowance 残量を確認する

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- allowance \
  --from address:"$TREASURY_ADDR" \
  --spender address:"$SPENDER"
```

出力 (stroop) を 10^7 で割ると人間向けの金額になる。例: `300000000` → 30.0000000 KAS。

### UC-05 残高を確認する (`balance`)

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- balance \
  --id $ACCOUNT
```

`$ACCOUNT` は G... でも C... でも可。一般アカウントは trustline が必要。コントラクトアドレスは不要。

### UC-06 Treasury から直接送金する (`transfer`)

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$TREASURY_KEY" \
  --sign-with-key "$TREASURY_KEY" \
  -- transfer \
  --to address:"$PARTICIPANT" \
  --amount i128:300000000
```

小数扱いを誤らないよう stroop で指定する。ユーザー宛ては trustline 必須。

### UC-07 Allowance を用いて代理送金する (`transfer_from`)

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- transfer_from \
  --spender address:"$SPENDER" \
  --from address:"$TREASURY_ADDR" \
  --to address:"$PARTICIPANT" \
  --amount i128:300000000
```

コントローラ等が代理送金する際の基本パターン。allowance 不足時は `HostError: Error(Contract, #8)` (`InsufficientAllowance`) で失敗する。

### UC-08 Burn（償却）する

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$TREASURY_KEY" \
  --sign-with-key "$TREASURY_KEY" \
  -- burn \
  --from address:"$TREASURY_ADDR" \
  --amount i128:100000000
```

- 指定したアカウントの保有残高が減少し、`total_supply` も同量減少する。
- 発行量を恒久的に減らしたい場合に利用。

### UC-09 Total Supply を確認する

```bash
stellar contract invoke \
  --id "$SAC_ID" \
  --network "$NETWORK" \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- total_supply
```

単位は stroop。burn や mint（クラシック資産の追加発行）に応じて変動する。

### UC-10 Sponsor 付きで trustline を作成する

クラシック資産の受領者が手数料を負担せずに trustline を開設する例。

```bash
stellar tx build \
  --network "$NETWORK" \
  begin-sponsoring-future-reserves --source-account "$ASSET_ISSUER" --sponsored "$PARTICIPANT" \
  change-trust --source-account "$PARTICIPANT" --asset "${ASSET_CODE}:${ASSET_ISSUER}" \
  end-sponsoring-future-reserves --source-account "$PARTICIPANT" \
  sign --key "$ASSET_ISSUER_KEY" \
  sign --key "$PARTICIPANT_KEY" \
  submit \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015"
```

`ASSET_ISSUER` がリザーブ代を肩代わりするため、参加者は手数料無しで trustline を作成できる。

### UC-11 Mint (クラシック資産の追加発行)

クラシック資産は従来通り `payment` で発行者 → treasury へ送金する。SAC 側に専用 `mint` は存在しないため参考として記載。

```bash
stellar tx build \
  --network "$NETWORK" \
  payment --source-account "$ASSET_ISSUER" --destination "$TREASURY_ADDR" \
          --amount 5000 --asset "${ASSET_CODE}:${ASSET_ISSUER}" \
  sign --key "$ASSET_ISSUER_KEY" \
  submit \
  --rpc-url "$RPC_URL" \
  --network-passphrase "Test SDF Network ; September 2015"
```

発行量を増やした後は `total_supply` を再確認し、必要なら allowance も追加する。

## 5. よくある失敗と対処

| 症状                             | 主な原因                                     | 対処                                                    |
| -------------------------------- | -------------------------------------------- | ------------------------------------------------------- |
| `HostError: Error(Contract, #8)` | allowance 不足 / 期限切れ                    | `approve` を再実行し金額・有効期限を更新する            |
| `HostError: Error(Contract, #9)` | amount が仕様外 (0 以下、上限超過)           | 小数 7 桁換算に従い妥当な値を指定する                   |
| `LedgerBoundsExceeded`           | `expiration_ledger` が最新レジャーを下回った | 最新レジャーを取得し直してから再実行                    |
| `trustline not found`            | 受取アカウントに trustline がない            | 事前に `change-trust` を作成（必要ならスポンサー付き）  |
| `not_authorized`                 | 署名者が資産を扱う権限を持っていない         | 署名に asset issuer / treasury の鍵を使用しているか確認 |

## 6. 補足メモ

- Stroop 換算: `表示額 × 10^7 = stroop`。例: 0.5 KAS → `5000000`。
- `approve` は Treasury の署名が必須。秘密鍵をサーバ常駐させる場合は十分な管理が必要。
- 長期イベントでは `EXP_LEDGER` のバッファを週単位など運用に合わせて設定する。例: 1 週間 ≒ 24,200 レジャー → 25,000 で余裕を持たせる。
- allowance を減らすと `transfer_from` が失敗するため、トップアップ前に残高を確認すると安全。
- SAC の `burn` は供給量を減らすのみで、クラシック資産側の発行者設定には影響しない。
- mainnet / testnet / custom ネットワークで SAC ID が異なるため、環境ごとに `.env` へ記録する。

---

このドキュメントは全ての SAC 資産で共通利用を意図しています。追加ユースケースが必要になった場合は、既存のセクション構成に合わせて追記してください。
