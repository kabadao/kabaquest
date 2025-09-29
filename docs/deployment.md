### デプロイ（Contracts / アプリ）

#### 前提ツール

- Stellar CLI（旧 Soroban CLI）: `stellar`
- Docker or mise 固定の実行環境

#### コントラクトのビルド/デプロイ（概要）

1. WASM ビルド（各コントラクトの Rust プロジェクト）
2. ネットワーク選択（testnet/mainnet）と RPC URL 設定
3. デプロイ
   ```bash
   stellar contract deploy --wasm <path/to/contract.wasm>
   ```
4. 得られたコントラクト ID を `.env` および `system_contracts` に反映（必要に応じて）

#### Passkey Smart Wallet（デプロイ/再利用）

- サーバ側の `WalletOrchestrator` が `credentialId` と `rpId` に基づく決定論的マッピングでデプロイ/再利用を実行。
- 変数:
  - `PASSKEY_FACTORY_DEPLOYER_SECRET`（署名鍵）
  - `PASSKEY_SMART_WALLET_WASM_HASH`（WASM ハッシュ）
  - `PASSKEY_FACTORY_CONTRACT_ID` 等

#### KAS 関連

- 変数:
  - `KAS_CONTRACT_ID`, `KAS_CONTROLLER_CONTRACT_ID`
  - `KAS_CALLER_ADDRESS`, `KAS_CALLER_SECRET`（スポンサー）
  - `KAS_NETWORK`, `KAS_RPC_URL`, `KAS_NETWORK_PASSPHRASE`
- 送信経路:
  - 直接 RPC（`KAS_RPC_MODE=rpc`）
  - Launchtube リレー（`KAS_RPC_MODE=launchtube` + `LAUNCHTUBE_URL`, `LAUNCHTUBE_JWT`）

#### アプリ（API + SPA）

```bash
bun run build
bun run start   # PORT=5000 既定
```

#### 環境変数反映

- `.env.example` を単一情報源として更新し、実環境では `.env` にのみ実値。
- 重要: `PASSKEY_RP_ID` とフロントの `VITE_PASSKEY_RP_ID` は一致させる。

#### 運用メモ

- 失敗時のロールバックは Git タグ/リリースベースで実施。
- コントラクト ID の更新は PR に含めて追跡。
