### アーキテクチャ概要

#### コンポーネント

- **クライアント**: Vite + React SPA（`client/`）。主要 UI は `PasskeyAuth.tsx`（認証）、`TokenSending.tsx`（KAS 返却/送金）。サイン組立は `lib/passkeyWallet.ts`。
- **サーバ**: Express API（`server/`）。エントリは `server/index.ts`、ルーティングは `server/routes.ts` に集約。業務ロジックは `services/`、I/O は `controllers/` に配置。
- **コントラクト**: Soroban/Stellar（`contracts/`）。KAS トークン、コントローラ、SBT、Passkey スマートウォレット関連。
- **サブモジュール**: `vendor/passkey-kit`（p23 固定）。クライアントの WebAuthn 署名/Wallet 接続、サーバの補助に利用。
- **DB スキーマ**: Drizzle（`shared/schema.ts`）。マイグレーションは `migrations/`、実行は `bun run db:migrate`。

#### 主要ディレクトリ

- `client/`: React UI とブラウザロジック（`components/`, `lib/`）。
- `server/`: Express エンドポイント、サービス、オーケストレーション（Passkey・KAS・SBT）。
- `shared/`: DB スキーマ（単一情報源）。
- `vendor/passkey-kit/`: Passkey Kit（p23）。
- `docs/`: 本ドキュメント群。

#### データフロー（高レベル）

1. **Passkey 登録/認証**
   - クライアント: `lib/passkeyKit.ts` が `/api/passkey/register/*` と `/api/passkey/authenticate/*` を呼び、`@simplewebauthn/browser` で操作。
   - サーバ: `passkeyServer.ts` がオプション生成/検証。成功時に `user_passkeys` 永続化、`WalletOrchestrator` が `credentialId` に基づきスマートウォレットをデプロイ/再利用。
2. **KAS 返却/送金（Quest5）**
   - クライアント: `lib/passkeyWallet.ts` で `SACClient` によりトランザクションを組立・シミュレーションし、`PasskeyKit.sign(..., { keyId: credentialId })` で署名。
   - サーバ: `controllers/tokenReturnController.ts` → `services/tokenReturnService.ts` → `services/kasContract.ts` が送信/履歴/残高を処理。設定は `server/config/tokenReturn.ts`。
3. **SBT/NFT**
   - エンドポイントは `server/routes.ts`。発行/失効やメタデータは `shared/schema.ts` のテーブルへ記録。

#### クロスカット

- **環境変数**: `.env.example` を単一情報源。Passkey（`PASSKEY_RP_ID`/`PASSKEY_ORIGIN`）とクライアント（`VITE_PASSKEY_RP_ID`）は一致させる。
  - `VITE_PASSKEY_RP_ID`: iPhone での Face ID プロンプト表示に必要。未設定時は`window.location.hostname`が使用される。
- **Secrets**: `.env` のみ。`KAS_CALLER_SECRET`, `PASSKEY_FACTORY_DEPLOYER_SECRET` などはコミット禁止。
- **ログ/品質**: `bun run check` / `bun run build`。コントラクトは `cargo test`。過大ログは `SERVER_LOG_MAX_LENGTH` で制御。

#### ランタイム

- 開発: `bun run dev`（API+Vite 同一プロセス、PORT 既定 5000）。
- 本番: `bun run build` → `bun run start`（`dist/index.js`）。
- RPC 経路は `KAS_RPC_MODE=rpc` または `launchtube`（`LAUNCHTUBE_URL/JWT`）。

#### 重要ポイント

- 送金時はログイン時と同一の `credentialId` を用いた署名（allowCredentials）。欠落時は再認証へ誘導。
- `rpId`/`origin` の不一致や認証器ミスマッチは WebAuthn 失敗の主要因。明示指定と再認証フォールバックで回避。
