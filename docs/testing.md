### テスト / 品質

#### Node 側

- 型チェック: `bun run check`
- ビルド確認: `bun run build`

#### コントラクト

- 単体: `cargo test -p <crate>`（例: `kas_controller`, `poap_sbt`）

#### WebAuthn（実機）

- Chrome/Safari で登録/認証 → Wallet 作成 → KAS 送受信 → SBT ミントを確認。
- 失敗時は `rpId`/`origin` と `credentialId` の整合を最優先で確認。
