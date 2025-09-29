# kas_controller ユースケース集

最終更新: 2025-09-24
この文書は `docs/contracts/kas_controller.md` を補完し、運用・トレーニング時に利用する想定シナリオをまとめます。

## 共通フォーマット
- **シナリオ名**
- **前提条件**
- **目標**
- **手順** (番号付き)
- **期待結果**
- **備考 / 注意点**

## UC-01: 初期セットアップ (初回デプロイ)

**前提条件**
- KAS SAC ID (`KAS_SAC_ID`) および Treasury/Controller 用の G... アカウントが作成済み。
- Stellar CLI が利用可能で `.env.local` に必要項目が記載されている。
- `deploy_kas.sh` を利用するか手動で `stellar contract` コマンドを実行する準備がある。

**目標**
- `kas_controller` コントラクトをデプロイ・初期化し、faucet 設定を 1 件登録する。

**手順**
1. WASM ビルド・デプロイ (scripts/deploy_kas.sh 参照)。
2. `init` を実行し、token (SAC ID)、treasury、admins、decimals=7 を設定。
3. Treasury から Controller への allowance を設定 (`stellar contract invoke --id "$KAS_SAC_ID" -- approve ...`)。
4. `set-faucet-config` でイベント ID / amount / cooldown を登録。
5. `get-required-allowance` を呼び、必要額が allowance を超えていないか確認。

**期待結果**
- Storage に token/treasury/admins/decimals が保存。
- Faucet 設定が有効 (`enabled=true`)、allowance total が設定した amount に一致。
- `ConfigUpdated` イベントが発行される。

**備考**
- `deploy_kas.sh --execute` を使用すると上記フローを一括実施可能。
- イベント ID は UUID をダッシュ無し hex に変換し、`BytesN<16>` として指定する。

## UC-02: Faucet 設定の更新 (変更・停止)

**前提条件**
- UC-01 により初期設定が完了している。
- 管理者アカウント (G...) のシークレットまたは `stellar keys` エイリアスが利用可能。

**目標**
- 既存イベントの配布条件を変更、または停止する。

**手順 (変更)**
1. `set-faucet-config` で同じ `event_id` を指定し、新しい `amount` や `cooldown_secs` を渡す。
2. CLI 実行後、`ConfigUpdated` イベントを確認。
3. `get-required-allowance` で必要合計額を把握し、必要なら allowance を再設定。

**手順 (停止)**
1. `set-faucet-config` で `enabled=false` を指定。
2. `AllowanceTotal` が減少したことを `get-required-allowance` で確認。
3. もしくは `remove-faucet-config` で設定を削除。

**期待結果**
- 設定変更後、Claim 時の配布額やクールダウンが新しい値に従う。
- 停止したイベントは `ClaimFailed (reason=not_configured)` となる。

**備考**
- `enabled=false` と `remove-faucet-config` の違い: 前者は設定を残したまま停止、後者は完全削除。
- allowance の差分は `enabled` フラグのオン/オフで自動調整される。

## UC-03: 緊急停止 (Emergency Stop) の適用

**前提条件**
- 管理者アカウントの認可情報がある。
- あるイベントまたは全イベントを一時的に停止したい状況。

**目標**
- グローバルもしくはイベント単位で Claim を停止し、クラッシュや誤配布を防止する。

**手順 (グローバル停止)**
1. `toggle-emergency-stop-global --enabled true` を実行。
2. `EmergencyToggled` イベントが `target=global` で発行される。
3. 必要に応じて `--enabled false` で解除。

**手順 (イベント単位)**
1. `toggle-emergency-stop-event` に `event_id` を渡し `enabled=true`。
2. `EmergencyToggled` イベントで `target=event`, `event_id` を確認。
3. 解除時は `enabled=false`。

**期待結果**
- 停止中に Claim を行うと `EmergencyStopGlobal` または `EmergencyStopEvent` エラー。
- 解除後に正常な Claim が再開可能。

**備考**
- 緊急停止は allowance 合計には影響しない。
- イベント停止は `remove-faucet-config` とは独立して管理される。

## UC-04: Allowance 不足の検知と復旧

**前提条件**
- Treasury から Controller への allowance が不足している可能性。
- `set-faucet-config` で有効なイベントが存在。

**目標**
- allowance 不足を検知し、必要額を再設定してクレーム失敗を防ぐ。

**手順**
1. `get-required-allowance` を呼び、必要 stroop を確認。
2. Treasury が `stellar contract invoke -- approve --amount <>= required` を実行し十分な allowance を確保。
3. Claim をテストし、成功することを確認。

**期待結果**
- `ClaimFailed (reason=insufficient_allowance)` が発生しなくなる。
- `allowance::Checker::ensure` が成功し、イベントが有効になる。

**備考**
- `deploy_kas.sh --topup-allowance` を使用すると自動で追加分を設定可能。
- allowance の `expiration_ledger` が過去になっていないか確認する。

## UC-05: Claim フローの検証

**前提条件**
- 少なくとも 1 つのイベントが有効 (`enabled=true`)。
- Treasury allowance が十分。
- 参加者用アカウント (G...) が存在。

**目標**
- 参加者が KAS を受け取れることを確認し、クールダウン/イベント停止をテストする。

**手順**
1. 参加者が `claim` を実行し、`Claimed` イベントが出力されることを確認。
2. 連続実行し、クールダウン中は `ClaimFailed` (`reason=cooldown_active`) になることを確認。
3. 緊急停止を設定すると `ClaimFailed (reason=emergency_stop_*)` になることを確認。

**期待結果**
- 初回の Claim で KAS 残高が加算される。
- クールダウンや停止が適切に機能する。
- `last_claim` が更新され、クールダウン解除後は再度 Claim 可能。

**備考**
- `tx_type` はアプリ固有の文字列 (例: `quest`, `reward`) を設定。監査ログ用途。
- 参加者アカウントに trustline を忘れず作成。

## UC-06: 既存イベントの切り替え (デモ / 本番の差し替え)

**前提条件**
- 複数イベントを切り替えて利用する運用シナリオ。
- `docs/passkey_kas_integration.md` のワークフローに従い、デモと本番を区別したい場合。

**目標**
- 既存のイベントを停止し、新しいイベントに対して faucet 設定を行い直す。

**手順**
1. 現在のイベントを `enabled=false` または `remove-faucet-config` で停止。
2. 新しいイベント ID で `set-faucet-config` を追加。
3. Frontend/Server 側の設定 (環境変数や API パラメータ) を新しい ID に更新。
4. Allowance の合計を再確認し不足があれば補充。

**期待結果**
- 旧イベントの Claim は `not_configured`。新イベントで請求可能。
- `ConfigUpdated` / `ConfigRemoved` イベントでログ履歴が残る。

**備考**
- この切り替え操作は QA/Dev/本番で同じ手順。Mermaid 図を参照し関係性を再確認する。

---
これらユースケースは、`docs/contracts/kas_controller.md` の仕様説明を補完する。シナリオを追加する場合は共通フォーマットに従い記述すること。
