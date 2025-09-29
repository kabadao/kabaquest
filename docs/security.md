### セキュリティ / Secrets 取扱

#### 原則

- Secrets は `.env` のみ。リポジトリにコミットしない。
- `.env.example` にキー名のみを記載し、説明は `docs/env.md` に補足。
- サブモジュール `vendor/passkey-kit` は p23 固定。

#### 代表的な Secrets

- `KAS_CALLER_SECRET`, `PASSKEY_FACTORY_DEPLOYER_SECRET`, `PARTICIPANT_JWT_SECRET` など。

#### ログ

- 過剰なペイロード/Secrets をログに出さない。`SERVER_LOG_MAX_LENGTH` で抑制可能。

#### スキャン

- 任意で gitleaks/GitHub secret scanning の導入を推奨。
