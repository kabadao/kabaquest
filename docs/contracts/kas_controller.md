# kas_controller コントラクト詳細仕様

最終更新: 2025-09-24
対象コントラクト: `contracts/kas_controller`

## 1. 目的と前提条件

### 1.1 役割

- Soroban 上で KAS トークンをイベント単位で配布する **faucet コントローラ**。
- Treasury アカウントが付与する `allowance` を管理し、参加者のクレーム操作を代理で実行する。
- 管理者 (admin) が `set_faucet_config` を通じてイベントごとに配布額・クールダウン・有効状態を管理。
- グローバル/イベント単位の緊急停止 (Emergency Stop) フラグにより請求フローを一時停止可能。

### 1.2 前提

- KAS はクラシック資産 + SAC 構成。SAC の `contractId` を token アドレスとして使用。
- Treasury はクラシック資産の発行体側で allowance を委譲するアカウント。
- 管理者アカウントは初期化時に Soroban `Address` として登録され、追加/削除 API は現状提供しない。
- 7 桁小数 (stroops: `10^7`) を最小単位として取り扱う。

### 1.3 想定 CLI/環境変数

- Stellar CLI (旧 Soroban CLI)
- `PASSKEY_*`, `KAS_*` などの環境変数は `docs/passkey_kas_integration.md` に準拠
- `.env.local` には以下を記録: `KAS_CONTRACT_ID`, `KAS_CONTROLLER_CONTRACT_ID`, `KAS_TREASURY_ADDRESS`, `KAS_SAC_ID`

## 2. コンポーネント構成

```
+-------------------+
| Treasury (G...)   |
|  - allowance set  |
+---------+---------+
          |
          v
+-------------------+        +---------------------------+
| kas_controller    |<------>| Admins (G...)             |
|  - faucet configs |        |  - require_auth           |
|  - emergency stop |        +---------------------------+
|  - claim handler  |
+---------+---------+
          |
          v
+-------------------+
| KAS SAC (C...)    |
|  - transfer_from  |
+-------------------+
          |
          v
+-------------------+
| Participant (G... |
+-------------------+
```

Mermaid 版 (参考):

```mermaid
graph TD
  Treasury((Treasury G...)) -->|allowance| Controller
  Admins((Admins)) -->|require_auth| Controller
  Controller[kas_controller] -->|transfer_from| SAC[(KAS SAC C...)]
  SAC --> Participant((Participant G...))
```

## 3. 公開エントリポイント

| 関数名                                                                     | 引数                                           | 認可                                      | 主なエラー                                                                                           | 説明                                                                                                    |
| -------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `init(env, token, treasury, admins, decimals)`                             | `Address`, `Address`, `Vec<Address>`, `u32`    | なし                                      | `InvalidConfig`, `InitImmutableMismatch`                                                             | 初期化。既存値と一致すれば冪等。`decimals` は 7 固定。                                                  |
| `set_faucet_config(env, caller, event_id, amount, cooldown_secs, enabled)` | `Address`, `BytesN<16>`, `i128`, `u64`, `bool` | caller.require_auth() & admin             | `InvalidConfig`, `Unauthorized`                                                                      | イベント単位の faucet 設定を作成/更新。enabled true の場合は `allowance_total` を加算。                 |
| `remove_faucet_config(env, caller, event_id)`                              | `Address`, `BytesN<16>`                        | admin                                     | `FaucetNotConfigured`, `Unauthorized`                                                                | Faucet 設定とイベント緊急停止フラグを削除。enabled true だった場合は `allowance_total` から差し引き。   |
| `toggle_emergency_stop_global(env, caller, enabled)`                       | `Address`, `bool`                              | admin                                     | `Unauthorized`                                                                                       | グローバル停止フラグを更新。イベントを跨いで請求を停止。                                                |
| `toggle_emergency_stop_event(env, caller, event_id, enabled)`              | `Address`, `BytesN<16>`, `bool`                | admin                                     | `Unauthorized`                                                                                       | 特定イベントのみを停止/解除。                                                                           |
| `claim(env, event_id, participant, tx_type)`                               | `BytesN<16>`, `Address`, `Symbol`              | なし (内部で treasury から transfer_from) | `FaucetNotConfigured`, `CooldownActive`, `EmergencyStop*`, `InsufficientAllowance`, `NotInitialized` | 参加者が KAS を受け取る。クールダウン、緊急停止、allowance をチェックし、成功時に `last_claim` を更新。 |
| `get_required_allowance(env)`                                              | なし                                           | なし                                      | `NotInitialized`                                                                                     | 有効な faucet 設定の合計必要額 (`allowance_total`) を stroop 単位で返す。                               |

補足:

- `amount` は stroop 単位 (`i128`)。30 KAS = `300000000`。
- `cooldown_secs` の最大値は 30 日 (`storage::MAX_COOLDOWN_SECS`)。
- `set_faucet_config` では `enabled` が true → `amount`、false → 0 として `allowance_total` の差分を反映。

### 3.1 引数詳細（invoke 時）

#### init

| 引数       | 型             | 説明                                                   | CLI 指定例                                   |
| ---------- | -------------- | ------------------------------------------------------ | -------------------------------------------- |
| `token`    | `Address`      | KAS SAC のコントラクトアドレス (`C...`)。              | `--token "$KAS_SAC_ID"`                      |
| `treasury` | `Address`      | KAS を保有し allowance を委譲するアカウント (`G...`)。 | `--treasury "$KAS_TREASURY_ADDRESS"`         |
| `admins`   | `Vec<Address>` | 管理者アカウント一覧。最低 1 件。                      | `--admins "[\"GADMIN...\"]"` (JSON 配列形式) |
| `decimals` | `u32`          | 常に `7` を指定。異なる値は `InvalidConfig`。          | `--decimals 7`                               |

> `init` は呼び出し時に追加認証不要だが、2 回目以降は既存値と一致しないと `InitImmutableMismatch`。

#### set_faucet_config

| 引数            | 型           | 説明                                                                                            | CLI 指定例                   |
| --------------- | ------------ | ----------------------------------------------------------------------------------------------- | ---------------------------- |
| `caller`        | `Address`    | 管理者アカウント (`G...`)。`caller.require_auth()` されるため `--source-account` と一致させる。 | `--caller "$ADMIN_ADDRESS"`  |
| `event_id`      | `BytesN<16>` | イベント識別子。UUID をダッシュ無し 32 hex に変換した文字列を指定。                             | `--event-id "$EVENT_ID_HEX"` |
| `amount`        | `i128`       | 配布額 (stroop)。例: 30 KAS = `300000000`。                                                     | `--amount 300000000`         |
| `cooldown_secs` | `u64`        | クールダウン秒数。最大 30 日 (`2592000`)。                                                      | `--cooldown-secs 86400`      |
| `enabled`       | `bool`       | faucet を有効化する場合 true。false は設定を残したまま停止。                                    | `--enabled true`             |

#### remove_faucet_config

| 引数       | 型           | 説明           | CLI 指定例                   |
| ---------- | ------------ | -------------- | ---------------------------- |
| `caller`   | `Address`    | 管理者。       | `--caller "$ADMIN_ADDRESS"`  |
| `event_id` | `BytesN<16>` | 対象イベント。 | `--event-id "$EVENT_ID_HEX"` |

#### toggle_emergency_stop_global

| 引数      | 型        | 説明                        | CLI 指定例                  |
| --------- | --------- | --------------------------- | --------------------------- |
| `caller`  | `Address` | 管理者。                    | `--caller "$ADMIN_ADDRESS"` |
| `enabled` | `bool`    | true で停止、false で解除。 | `--enabled true`            |

#### toggle_emergency_stop_event

| 引数       | 型           | 説明                        | CLI 指定例                   |
| ---------- | ------------ | --------------------------- | ---------------------------- |
| `caller`   | `Address`    | 管理者。                    | `--caller "$ADMIN_ADDRESS"`  |
| `event_id` | `BytesN<16>` | 対象イベント。              | `--event-id "$EVENT_ID_HEX"` |
| `enabled`  | `bool`       | true で停止、false で解除。 | `--enabled false`            |

#### claim

| 引数          | 型           | 説明                                                                 | CLI 指定例                             |
| ------------- | ------------ | -------------------------------------------------------------------- | -------------------------------------- |
| `event_id`    | `BytesN<16>` | 対象イベント。                                                       | `--event-id "$EVENT_ID_HEX"`           |
| `participant` | `Address`    | 受取アカウント (`G...`)。`--source-account` と一致させるのが一般的。 | `--participant "$PARTICIPANT_ADDRESS"` |
| `tx_type`     | `Symbol`     | ログ識別用の短い文字列 (例: `quest`, `reward`)。                     | `--tx-type quest`                      |

> `claim` は `caller.require_auth()` を行わないが、Soroban CLI では `--source-account` / `--sign-with-key` に参加者を指定する。

#### get_required_allowance

- 引数は不要。返り値は `i128` (stroop)。CLI では `-- get-required-allowance` のみで呼び出す。

## 4. 内部モジュール構成

| モジュール     | 役割                                                                             |
| -------------- | -------------------------------------------------------------------------------- |
| `storage.rs`   | データキー定義、永続ストレージ get/set、初期化、allowance 集計。                 |
| `faucet.rs`    | Faucet 設定と claim ロジック。緊急停止・クールダウン・allowance チェックを実装。 |
| `admin.rs`     | 管理者認証と緊急停止トグル。`require_admin` が `caller.require_auth()` を行う。  |
| `allowance.rs` | TokenClient を使用し、必要 allowance のチェック/取得を行う。                     |
| `events.rs`    | Soroban イベント型と発火ヘルパ。理由コード (Symbol) を定義。                     |
| `error.rs`     | `KasError` 列挙 (contracterror)。                                                |
| `lib.rs`       | コントラクト本体 (`#[contractimpl]`)。API を公開。                               |

## 5. ストレージ構造

| DataKey                            | 型                                                | 説明                                      |
| ---------------------------------- | ------------------------------------------------- | ----------------------------------------- |
| `TokenAddress`                     | `Address`                                         | SAC の contract アドレス。                |
| `Treasury`                         | `Address`                                         | トークン配布元。                          |
| `Admins`                           | `Vec<Address>`                                    | 管理者一覧（初期化時のみ登録）。          |
| `Decimals`                         | `u32`                                             | 固定値 7。                                |
| `FaucetConfig(event_id)`           | `FaucetConfig { amount, cooldown_secs, enabled }` | イベント固有の設定。                      |
| `LastClaim(event_id, participant)` | `u64` (timestamp)                                 | 直近のクレーム時刻。                      |
| `EmergencyStopGlobal`              | `bool`                                            | グローバル停止フラグ。                    |
| `EmergencyStopEvent(event_id)`     | `bool`                                            | イベント単位での停止フラグ。              |
| `AllowanceTotal`                   | `i128`                                            | 有効な faucet 設定の配布額合計 (stroop)。 |

### FaucetConfig 制約

- `MIN_PAYOUT_AMOUNT = 1`
- `DEFAULT_PAYOUT_AMOUNT = 30 * 10^7`
- `MAX_PAYOUT_AMOUNT = DEFAULT_PAYOUT_AMOUNT`
- `MAX_COOLDOWN_SECS = 2,592,000 (30 日)`

## 6. 発行イベント

| イベント           | フィールド                                                                       | 目的                                 |
| ------------------ | -------------------------------------------------------------------------------- | ------------------------------------ |
| `Claimed`          | `event_id`, `participant`, `amount`, `treasury`, `token`, `tx_type`, `timestamp` | 成功クレームを通知。                 |
| `ClaimFailed`      | `event_id`, `participant`, `reason`, `retry_after_secs`, `timestamp`             | 失敗理由を通知 (`reason_*` Symbol)。 |
| `ConfigUpdated`    | `event_id`, `amount`, `cooldown_secs`, `enabled`, `actor`, `timestamp`           | Faucet 設定の作成/更新。             |
| `ConfigRemoved`    | `event_id`, `actor`, `timestamp`                                                 | Faucet 設定の削除。                  |
| `EmergencyToggled` | `target`, `event_id`, `enabled`, `actor`, `timestamp`                            | 緊急停止の切り替え。                 |

`reason_*` Symbol 一覧: `not_configured`, `cooldown_active`, `emergency_stop_global`, `emergency_stop_event`, `insufficient_allowance`

## 7. エラーコード (`KasError`)

| コード                  | 定数値 | 意味                                              |
| ----------------------- | ------ | ------------------------------------------------- |
| `NotInitialized`        | 1      | 初期化前に操作した。                              |
| `InitImmutableMismatch` | 2      | 冪等初期化で token/treasury/admins が一致しない。 |
| `Unauthorized`          | 3      | 管理者チェック失敗。                              |
| `FaucetNotConfigured`   | 4      | faucet 設定が存在しない。                         |
| `CooldownActive`        | 5      | クールダウン中。                                  |
| `EmergencyStopGlobal`   | 6      | グローバル停止中。                                |
| `EmergencyStopEvent`    | 7      | イベント停止中。                                  |
| `InsufficientAllowance` | 8      | allowance 不足。                                  |
| `InvalidConfig`         | 9      | パラメータ異常 (decimals, amount, cooldown 等)。  |

## 8. 運用フロー

### 8.1 初期化

1. `stellar contract deploy` で WASM をデプロイ (scripts/deploy_kas.sh 参照)。
2. `kas_controller` を `init` で初期化。引数:
   - `token`: SAC の contract アドレス
   - `treasury`: KAS を保有する G...
   - `admins`: 最低 1 アドレス
   - `decimals`: `7`
3. 戻り値 `Ok(())` で初期化完了。再実行時は冪等チェック。

ASCII シーケンス:

```
Treasury/Admins -> Controller : init(token, treasury, admins, 7)
Controller -> Storage : write core state
Controller -> Storage : write allowance_total = 0
```

### 8.2 Faucet 設定更新 (`set_faucet_config`)

1. 管理者が `event_id` (UUID 16byte) と `amount` (stroop) を指定。
2. `cooldown_secs` を設定。`enabled=true` の場合は allowance 合計に加算。
3. `ConfigUpdated` イベントを発行。
4. `AllowanceTotal` を `delta` だけ更新。

### 8.3 Faucet 設定削除 (`remove_faucet_config`)

- `enabled=true` だった設定は `AllowanceTotal` から減算。
- イベント停止フラグをクリア。

### 8.4 クレーム (`claim`)

1. `FaucetConfig` が存在し enabled か確認。
2. 緊急停止 (グローバル/イベント) をチェック。
3. クールダウン期間を確認。違反は `ClaimFailed` + `CooldownActive`。
4. `allowance::Checker::ensure` で `allowance` を検証。
5. `TokenClient::transfer_from(controller, treasury, participant, amount)` を実行。
6. `LastClaim` を現在時刻に更新。`Claimed` イベント発行。

### 8.5 緊急停止 (`toggle_emergency_stop_*`)

- 管理者が `enabled=true` で停止、`false` で解除。
- `EmergencyToggled` に `target` (`global` or `event`) が記録される。

### 8.6 Required Allowance の確認

- `get_required_allowance` で有効 faucet の総額 (stroop) を取得。
- Treasury は `allowance >= returned value` を維持する必要がある。

## 9. CLI 実行例

### 9.1 Faucet 設定 (scripts/deploy_kas.sh 相当)

```bash
stellar contract invoke \
  --id "$KAS_CONTROLLER_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$ADMIN_ALIAS" \
  --sign-with-key "$ADMIN_ALIAS" \
  -- set-faucet-config \
  --caller "$ADMIN_ADDRESS" \
  --event-id "$EVENT_ID_HEX" \
  --amount 300000000 \
  --cooldown-secs 86400 \
  --enabled true
```

- `--caller`: 管理者アカウント (`G...`)。Soroban 側で `require_auth()` が実行される対象。
- `--event-id`: faucet 設定を適用するイベント ID (16 byte)。UUID を 32 文字 hex に整形したものを渡す。
- `--amount`: 配布額 (stroop)。例では 30 KAS (`30 * 10^7`)。
- `--cooldown-secs`: クールダウン秒数。例では 24 時間 (86400 秒)。
- `--enabled`: true で有効化、false で停止状態にする。

### 9.2 Faucet 削除

```bash
stellar contract invoke \
  --id "$KAS_CONTROLLER_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$ADMIN_ALIAS" \
  --sign-with-key "$ADMIN_ALIAS" \
  -- remove-faucet-config \
  --caller "$ADMIN_ADDRESS" \
  --event-id "$EVENT_ID_HEX"
```

- `--caller`: 管理者アカウント。
- `--event-id`: 削除したいイベント ID。

### 9.3 クレーム

```bash
stellar contract invoke \
  --id "$KAS_CONTROLLER_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$PARTICIPANT_ALIAS" \
  --sign-with-key "$PARTICIPANT_ALIAS" \
  -- claim \
  --event-id "$EVENT_ID_HEX" \
  --participant "$PARTICIPANT_ADDRESS" \
  --tx-type quest
```

- `--source-account` / `--sign-with-key`: 参加者のアカウント情報。クレーム時の署名に使用。
- `--participant`: 受取先 (`G...`)。通常は `--source-account` と同一を指定。
- `--tx-type`: ログ識別用の `Symbol`。例では `quest`。

### 9.4 Allowance チェック

```bash
stellar contract invoke \
  --id "$KAS_CONTROLLER_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- get-required-allowance
```

- 追加引数は不要。返り値として必要な allowance 合計 (stroop) が標準出力に表示される。

## 10. テスト参照

| テスト                                      | 内容                                             |
| ------------------------------------------- | ------------------------------------------------ |
| `init_is_idempotent` (`lib.rs`)             | 初期化の冪等性と mismatch の検出。               |
| `faucet_entrypoints_update_storage`         | faucet 設定の作成/削除と権限チェック。           |
| `emergency_toggle_entrypoints_set_flags`    | 緊急停止の設定/解除と権限エラー。                |
| `claim_transfers_tokens_and_records_state`  | 成功クレーム時の残高/last_claim/allowance 検証。 |
| `claim_respects_cooldown_and_emits_failure` | クールダウン再試行時のエラーとイベント。         |
| `claim_fails_on_insufficient_allowance`     | allowance 不足時の挙動。                         |
| `Service::validations_trigger_errors`       | Faucet 設定のバリデーション。                    |

## 11. 更新手順・チェックリスト

1. コード変更時は該当モジュール (storage/faucet/etc.) を特定し、本書の該当章を更新。
2. 新しい DataKey を追加した場合はストレージ一覧に追記。
3. 新しいエラー/イベントを追加した場合は各章へ反映。
4. CLI 例に変更がないか確認 (scripts/deploy_kas.sh と合わせる)。
5. `docs/passkey_kas_integration.md` の該当箇所とリンク整合性をチェック。
6. ユースケース集 (`kas_controller_use_cases.md`) の前提・手順が影響を受けないか確認。

## 12. 用語

| 用語      | 説明                                                                              |
| --------- | --------------------------------------------------------------------------------- |
| Faucet    | イベント参加者にトークンを配布する仕組み。                                        |
| Allowance | Treasury → Controller に許可された残高。Soroban TokenInterface `approve` で設定。 |
| Event ID  | `BytesN<16>`。UUID をダッシュ無し 32 hex に正規化。                               |
| tx_type   | Claim 時に付与する `Symbol`。ログ区別用。                                         |

---

このドキュメントに関して不明点があれば、`contracts/kas_controller/src/` のソースおよび本書を参照してください。
