### トラブルシューティング

#### WebAuthn / Passkey

- 症状: 送金時に認証 UI が別の認証器を促す/失敗する

  - 対処: `credentialId` を強制（allowCredentials）。`rpId` を明示してサーバと一致させる。
  - 再試行: `NotAllowedError`/`InvalidStateError`/`unauthorized` の場合は、再認証 → 再署名ルートへ誘導。

- 症状: 登録/認証が `rpId/origin` 不一致で失敗

  - 対処: `PASSKEY_RP_ID` と `PASSKEY_ORIGIN`（サーバ）、`VITE_PASSKEY_RP_ID`（クライアント）を見直す。サブドメイン跨ぎに注意。

- 症状: iPhone で KAS 返却時に Face ID プロンプトが表示されず、QR コードスキャンやセキュリティキーの選択肢のみ表示される
  - 対処: `VITE_PASSKEY_RP_ID`を設定し、サーバの`PASSKEY_RP_ID`と一致させる。`client/src/lib/passkeyWallet.ts`の`connectWallet`と`sign`メソッドに`rpId`が明示的に渡されるように実装済み。

#### Soroban RPC / KAS

- 症状: `soroban_unavailable` / タイムアウト
  - 対処: RPC エンドポイント、`KAS_RPC_TIMEOUT_MS`/`KAS_RPC_POLL_INTERVAL_MS` を確認。リトライ戦略検討。
- 症状: 署名検証失敗 / `signed_invocation_invalid`
  - 対処: シミュレーションと署名のネットワーク/nonce が一致しているか確認。署名有効期限切れは再認証。

#### Soroban RPC / SBT

- 症状: SBT ミント/失効が `soroban_unavailable` / `soroban_timeout`
  - 対処: `SBT_ONCHAIN` を確認し、Soroban RPC URL (`KAS_RPC_URL`) や `SBT_RPC_TIMEOUT_MS` を適切に設定する。リトライは自動で最大 2 回。
- 症状: `unauthorized` / `AlreadyClaimed` が頻発
  - 対処: 署名者（`SBT_MINTER_ADDRESS` と `SBT_MINTER_SECRET`）の権限・残高を確認。既にミント済みの場合は 409 応答が返る仕様。

#### DB / マイグレーション

- 症状: 起動時にテーブル欠落
  - 対処: `bun run db:migrate` を再実行。`DATABASE_URL` を確認。
