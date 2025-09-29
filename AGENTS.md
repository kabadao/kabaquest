# Repository Guidelines

## プロジェクト構成

- `client/` は Vite + React SPA。`src/components/` に UI、`src/pages/` に画面。
- `server/` は Express API。`server/routes.ts` にて Passkey 登録/認証、メール更新、NFT/SBT 相当処理、トークン送信などのエンドポイントを提供します。
- `contracts/` 配下に `passkey_*`, `kas_controller`, `poap_sbt` を配置。`scripts/` には `deploy_passkey_factory.sh`, `deploy_kas.sh`, `deploy_poap.sh` を追加してください。
- passkey-kit は p23 ブランチを `vendor/passkey-kit` にサブモジュールとして取り込み、`package.json` は `file:` 参照で固定します。
- ドキュメントは `docs/passkey_kas_integration.md` に詳細設計があり、本書は実務フローのサマリーです。

## セットアップ & コマンド

- 依存関係は Bun を使用します: `bun install`
- 開発サーバ起動: `bun run dev`（API+Vite を同一プロセスで提供）
- ビルド: `bun run build`（クライアント=Vite、サーバ=esbuild）
- 本番起動: `bun run start`（Node.js による `dist/index.js`）
- サブモジュール（vendor/passkey-kit）は必ず初期化: `git submodule update --init --recursive`
- Stellar CLI (旧 Soroban CLI) を `mise` もしくは Docker で固定し、`stellar contract deploy --wasm <file>` で各コントラクトをデプロイ。
- `.env.example` を複製し以下を設定: `PASSKEY_RP_ID`, `PASSKEY_ORIGIN`, `PASSKEY_FACTORY_CONTRACT_ID`, `PASSKEY_REGISTRY_CONTRACT_ID`, `PASSKEY_POLICY_CONTRACT_ID`, `KAS_CONTRACT_ID`, `KAS_CONTROLLER_CONTRACT_ID`, `KAS_TREASURY_ADDRESS`, `KAS_NETWORK`, `DEFAULT_EVENT_ID`, `DATABASE_URL`。Secrets はリポジトリに含めないでください。

## 認証・トークン実装ガイド

- passkey-kit は p23（`vendor/passkey-kit` サブモジュール）を利用。Factory → Registry → Policy を自前デプロイし、得られた ID をサーバ環境変数へ設定します（`PASSKEY_FACTORY_CONTRACT_ID`, `PASSKEY_REGISTRY_CONTRACT_ID`, `PASSKEY_POLICY_CONTRACT_ID`）。
- KAS トークンは総供給 20,000。`./scripts/deploy_kas.sh` を使ってデプロイ＆初期化（WASM ビルド → 資産コントラクト初期化 →mint 権限取消 → コントローラ初期化 →allowance 設定 →faucet 登録）を自動化し、`.env.local` の `KAS_*` を更新します。`--topup-allowance` で allowance 補充、`--system-contracts` で Postgres の `system_contracts` に ID を反映できます。
- SBT は SEP-39 と OpenZeppelin Stellar Contracts 0.4.0 に準拠した譲渡不可 NFT。`poap_sbt` の `mint_to_contract_wallet` でイベント参加証明をコントラクトウォレットへ配布し、必要に応じ `revoke_sbt` で失効。
- 画像・メタデータはマネージド Pinning (例: Pinata, web3.storage) にアップロードし、CID をコントラクトとサーバ記録に保存します。

## テスト & 品質確認

- `bun run check` と `bun run build` で型・ビルドを確認し、`cargo test -p kas-controller` / `-p poap_sbt` でコントラクトの挙動を検証。
- WebAuthn は Chrome / Safari 実機で登録・認証・コントラクトウォレット生成を確認し、テストネットで KAS 送受信と SBT ミントのログを取得。
- 変更時はスクリーンショットや CLI ログを Pull Request に添付し、再現手順を共有します。

## コミット & 運用ルール

- コミットメッセージは命令形 70 文字以内 (例: `Add Stellar CLI deployment docs`)。関連 Issue を `Fixes #123` 形式でリンクしてください。
- Pull Request では概要・検証結果・Secrets の扱いを明記し、少なくとも 1 名のレビューを得てからマージします。
- デプロイ手順や環境変数に変更があった場合、本書と `docs/env.md`、`.env.example` を必ず更新してください。

## 参考ドキュメント

- `docs/passkey_kas_integration.md`
- `docs/vps_deployment.md`
- Stellar CLI: https://developers.stellar.org/docs/tools/cli/stellar-cli
- SEP-39: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0039.md
- OpenZeppelin Stellar Contracts 0.4.0: https://docs.openzeppelin.com/stellar-contracts/0.4.0/
