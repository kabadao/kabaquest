### リリース / 運用

#### ブランチ戦略

- `main`: 安定版
- `develop`: 統合
- `feature/*`: 機能別
- `hotfix/*`: 緊急修正

#### PR 要件

- タイトル: `<type>(<scope>): <description>`（コミット規約に準拠）
- 概要 / 動作確認結果 / Secrets 取扱 / 関連 Issue（`Fixes #123`）
- CI: `bun run check` と `bun run build` を通過。コントラクト変更時は `cargo test`。

#### デプロイ

- `.env.example` とドキュメント整合を必ず更新。
- コントラクト ID の更新は PR に含めて可視化。

#### ロールバック

- Git タグでリリース管理。必要時は `git revert` を使用。
