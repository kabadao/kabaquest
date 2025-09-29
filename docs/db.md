### データベース概要（Drizzle / PostgreSQL）

単一情報源: `shared/schema.ts`

主要テーブル（抜粋）

- `users`: ユーザー（email, displayName）
- `user_passkeys`: ユーザーのパスキー（`credential_id`, `public_key`, `counter`, `revoked_at` 等）
- `events`: イベント
- `event_participants`: イベント参加者（`user_id`, `contract_id`, `passkey_id_hash`, `wallet_state`, 進捗等）
- `contract_wallets`: ユーザー毎のウォレット紐付け（ユニーク）
- `passkey_events`: 監査ログ（register/authenticate 成否や UA 等）
- `kas_faucet_logs`: Faucet/配布ログ
- `transaction_records`: 送金記録（`from_address`, `to_address`, `amount`, `asset_code` 等）
- `sbt_records`: SBT 発行/失効の記録
- `system_contracts`: システムで使用するコントラクト ID 類
- `ipfs_assets`: IPFS に保存したメタデータ等

マイグレーション

- 設定: `drizzle.config.ts`
- 実行: `bun run db:migrate`
- 初期データ: `bun run db:seed`（`scripts/seed_initial_event.ts`）

注意

- スキーマ変更時は `.env.example` と関連ドキュメント（Passkey/KAS 連携）を更新。
- `DEFAULT_EVENT_ID` が未設定の場合、先頭イベント行を使用（`WalletOrchestrator`）。
