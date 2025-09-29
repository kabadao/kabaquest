### Passkey 連携（概要）

#### 実装ポイント

- クライアント
  - `client/src/components/PasskeyAuth.tsx`: 認証 UI とログイン状態設定
  - `client/src/lib/passkeyKit.ts`: 登録/認証フロー（`startRegistration` / `startAuthentication`）
  - `client/src/lib/passkeyWallet.ts`: `PasskeyKit` による Wallet 接続・署名（`connectWallet`/`sign`）
- サーバ
  - `server/passkeyServer.ts`: `@simplewebauthn/server` を用いた登録/認証オプション生成と検証
  - `server/routes.ts`: `/api/passkey/*` エンドポイント集約
  - `server/wallet/WalletOrchestrator.ts`: `credentialId` に紐づくスマートウォレットのデプロイ/再利用

#### フロー

1. 登録（register）
   - begin → ブラウザで作成 → complete で検証 → `user_passkeys` 永続化 → Wallet 作成/再利用
2. 認証（authenticate）
   - begin（allowCredentials を必要に応じて指定）→ ブラウザで認証 → complete で検証・カウンタ更新 → 参加者情報返却
3. 送金時署名
   - `passkeyWallet.ts` で `SACClient` の `transfer(..., { simulate: true })` を組立 → `PasskeyKit.sign(assembled, { keyId: credentialId })` → 署名済みペイロードを API へ送付

#### ベストプラクティス

- `rpId`/`origin` はサーバとクライアントで一致させる（例: `PASSKEY_RP_ID` と `VITE_PASSKEY_RP_ID`）。
- 送金時はログインで確定した `credentialId` を常に使用（allowCredentials）。欠落時は再認証へ誘導。
- 失敗時（NotAllowed/InvalidState/unauthorized）は即時に再認証 → 再署名をリトライ。
- ユーザーが複数の認証器（OS/1Password）を使う場合は、複数パスキー登録の運用を許容し、切替は明示的な再認証で行う。

#### 将来の拡張（要承認）

- 登録時に `displayName` を受け取り `userDisplayName` に反映。
- `userVerification` を `required` に統一（サブモジュール改変が必要な場合あり）。
- サーバ完結型署名（リモート署名サービス）オプションの検討。
