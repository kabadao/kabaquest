### 環境変数一覧（抜粋）

#### Passkey/WebAuthn

- `PASSKEY_RP_ID`: WebAuthn Relying Party ID（例: localhost）
- `PASSKEY_ORIGIN`: 期待オリジン（例: http://localhost:5000）
- `PASSKEY_FACTORY_CONTRACT_ID`, `PASSKEY_REGISTRY_CONTRACT_ID`, `PASSKEY_POLICY_CONTRACT_ID`
- `PASSKEY_FACTORY_DEPLOYER_SECRET`, `PASSKEY_FACTORY_DEPLOY_TIMEOUT`, `PASSKEY_SMART_WALLET_WASM_HASH`, `PASSKEY_SMART_WALLET_VERSION`

（クライアント）

- `VITE_PASSKEY_RP_ID`: 署名時に明示する rpId（サーバの `PASSKEY_RP_ID` と一致推奨）
  - iPhone での Face ID プロンプト表示に必要
  - 未設定時は `window.location.hostname` が使用される
  - サブドメイン跨ぎの場合は明示的に設定が必要

#### KAS / トークン返却

- `KAS_CONTRACT_ID`, `KAS_CONTROLLER_CONTRACT_ID`
- `KAS_NETWORK`（testnet/mainnet）, `KAS_NETWORK_PASSPHRASE`
- `KAS_RPC_URL`, `KAS_RPC_BASE_FEE`, `KAS_RPC_POLL_INTERVAL_MS`, `KAS_RPC_TIMEOUT_MS`
- `KAS_CALLER_ADDRESS`, `KAS_CALLER_SECRET`（スポンサー）
- `KAS_TREASURY_ADDRESS`, `DEFAULT_KAS_FAUCET_AMOUNT`
- `KAS_RPC_MODE`（`rpc` / `launchtube`）
- `LAUNCHTUBE_URL`, `LAUNCHTUBE_JWT`, `LAUNCHTUBE_TIMEOUT_MS`
- `TOKEN_RETURN_MIN_AMOUNT`, `TOKEN_RETURN_DEBUG`

#### SBT/NFT

- `SBT_ONCHAIN`（`true` で Soroban RPC へ送信、未設定/`false` はモック）
- `SBT_MINTER_ADDRESS`, `SBT_MINTER_SECRET`
- `SBT_RPC_TIMEOUT_MS`（Soroban RPC タイムアウト、既定 20000）
- `POAP_SBT_CONTRACT_ID`（または `SBT_CONTRACT_ID`）
- `SBT_ADMIN_TOKEN` / `ADMIN_API_TOKEN`（管理 API 向け）

#### 認証・その他

- `PARTICIPANT_JWT_SECRET`, `PARTICIPANT_JWT_TTL_SECONDS`
- `DEFAULT_EVENT_ID`
- `DATABASE_URL`
- `PORT`

備考:

- 実値は `.env` にのみ保存し、リポジトリにはコミットしないこと。
- `.env.example` を単一情報源として更新（新規変数を追加したら必ず反映）。
