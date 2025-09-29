## KabaQuest

Vite + React SPA と Express API、Soroban（Stellar）コントラクト群を統合したフルスタックリポジトリです。Passkey 認証は passkey-kit p23 を vendor（サブモジュール）して利用します。

### イベント用デモプロダクト（要件サマリー）

展示イベントの LP（ランディングページ）上で、クエスト形式の一連体験を完結するデモです。参加者がスマホで QR からアクセスし、Passkey ウォレット作成 → NFT 受領 → KAS 受取 → KAS 返却（景品交換）までをシンプルに体験できます。

- 構成/UX

  - シンプルで直感的、スマホ最適化。カバ DAO の世界観に沿った温かいデザイン。
  - ページ内をスクロールしながらクエストを順に進行。

- クエストフロー

  1. LP 表示（QR からアクセス）
  2. Passkey ウォレット作成（WebAuthn → コントラクトウォレット紐付け）
  3. NFT 受領（メール登録 → 参加証明 NFT を発行・記録）
  4. トークン受信（ウォレットアドレスを QR 表示 → スタッフ端末から KAS 配布）
  5. トークン送信（指定先へ KAS 返却 → Tx 確認後に景品受取情報を表示）

- 非機能・技術
  - セキュリティ: HTTPS、Secret は `.env` のみ管理。
  - パフォーマンス: 軽量な UI、送受信/ミント処理の最適化。
  - スケーラビリティ: 参加者増を見据えた構成（RPC/バンドラー切替、DB 設計）。
  - スタック: Frontend=React+Vite、Backend=Express、Blockchain=Stellar Soroban、DB=PostgreSQL（Drizzle）。

### 要件

- Node.js >= 18, Bun >= 1.0（パッケージ管理とビルドに使用）
- Docker（任意: Postgres を `docker-compose.yml` で起動する場合）

### 初期化（クローン直後）

```bash
git clone --recurse-submodules <your-repo-url>
cd KabaQuest

# 依存をインストール（bun）
bun install

# 環境変数テンプレート
cp .env.example .env
# 必要値を設定（docs/env.md を参照）

# DB を Docker で起動する場合
docker compose up -d db

# マイグレーション & シード（任意）
bun run db:migrate
bun run db:seed
```

### 開発

```bash
bun run dev
# 既定ポート: PORT が未設定なら 5000
# http://localhost:5000 で API + クライアント（開発時は Vite を同一プロセスで起動）
```

### ビルド / 本番起動

```bash
bun run build
bun run start   # Node.js で dist/index.js を起動（PORT 既定は 5000）
```

### 主なスクリプト

```bash
bun run dev        # 開発サーバ（Express + Vite）
bun run build      # クライアント: Vite / サーバ: esbuild
bun run start      # 本番サーバ（dist/index.js）
bun run check      # TypeScript 型チェック
bun run db:migrate # Drizzle でマイグレーション
bun run db:seed    # 初期データ投入
```

### プロジェクト構成（抜粋）

```text
client/     # Vite + React SPA
server/     # Express API（開発時は Vite 統合、本番は静的配信）
contracts/  # Soroban コントラクト（Rust）
vendor/     # passkey-kit（p23）サブモジュール
docs/       # 設計・運用ドキュメント
```

### 環境変数

環境変数の詳細と意味は `docs/env.md` を参照してください。実値は `.env` にのみ保存し、リポジトリへはコミットしません（`.env.example` を単一情報源として更新）。

### passkey-kit（p23）の導入方針

- `vendor/passkey-kit` にサブモジュールとして取り込み、`package.json` は `file:` 参照で固定しています。
- 既存リポジトリの再取得時は必ずサブモジュールを初期化してください。

```bash
git submodule update --init --recursive
```

### ドキュメント

- `docs/architecture.md`: 全体構成とデータフロー
- `docs/setup.md`: セットアップ手順
- `docs/env.md`: 環境変数の一覧
- `docs/server_api.md`: 主要エンドポイント一覧
- `docs/db.md`: スキーマ概要とマイグレーション
- `docs/passkey_integration.md`: Passkey 連携の実装ポイント
- `docs/deployment.md`: コントラクト/アプリのデプロイ
- `docs/troubleshooting.md`: よくある問題と対処
- `docs/testing.md`: テスト/品質ゲート
- `docs/security.md`: Secrets/セキュリティ方針
- `docs/release.md`: ブランチ/PR/リリース方針

### 参考リンク

- passkey-kit: [kalepail/passkey-kit](https://github.com/kalepail/passkey-kit)
- Stellar CLI: [Stellar CLI ドキュメント](https://developers.stellar.org/docs/tools/cli/stellar-cli)
- Soroban スマートコントラクト: [Getting Started](https://developers.stellar.org/docs/build/smart-contracts)

### 実体リンク（testnet）

- KAS アセット（Code/Issuer）: [KAS-GBROY63D6CP6MWU2BPB4CSYELMGXDJJXMWSB6UKX72YFOVC7E7EWXVG3](https://stellar.expert/explorer/testnet/asset/KAS-GBROY63D6CP6MWU2BPB4CSYELMGXDJJXMWSB6UKX72YFOVC7E7EWXVG3-1)
- KAS トークンコントラクト: [CDEXT3GM5KC37CXZQTCSVN6VPCB7LRVTNIDI7W6TIYYA4QNKYL4UGUUE](https://stellar.expert/explorer/testnet/contract/CDEXT3GM5KC37CXZQTCSVN6VPCB7LRVTNIDI7W6TIYYA4QNKYL4UGUUE)
- KAS コントローラコントラクト: [CCV5SVX2LZBIMUJ4DICSGDBX257OARE4RI3IFDGA4TDGUUKYBKGYVORI](https://stellar.expert/explorer/testnet/contract/CCV5SVX2LZBIMUJ4DICSGDBX257OARE4RI3IFDGA4TDGUUKYBKGYVORI)
- POAP SBT コントラクト: [CBAY6FCUM5FYSYLXOL7WV7AFNQ27NLA75IBVZ42SSVFZ4FGI22EOFQFX](https://stellar.expert/explorer/testnet/contract/CBAY6FCUM5FYSYLXOL7WV7AFNQ27NLA75IBVZ42SSVFZ4FGI22EOFQFX)
- Passkey Factory コントラクト: [CAKJVPXMH6OAFVROKGY7RNMKONZUASELRMD5BT34JXBWLH3OS23I3VPJ](https://stellar.expert/explorer/testnet/contract/CAKJVPXMH6OAFVROKGY7RNMKONZUASELRMD5BT34JXBWLH3OS23I3VPJ)

参考（検索）:

- コントラクト/Tx 検索: `https://stellar.expert/explorer/testnet/search?term=<ID_OR_HASH>`
- アカウントページ: `https://stellar.expert/explorer/testnet/account/<G...>`

### .env（実体 ID の対応例）

```dotenv
KAS_ASSET_CODE=KAS
KAS_ASSET_ISSUER=GBROY63D6CP6MWU2BPB4CSYELMGXDJJXMWSB6UKX72YFOVC7E7EWXVG3

KAS_CONTRACT_ID=CDEXT3GM5KC37CXZQTCSVN6VPCB7LRVTNIDI7W6TIYYA4QNKYL4UGUUE
KAS_CONTROLLER_CONTRACT_ID=CCV5SVX2LZBIMUJ4DICSGDBX257OARE4RI3IFDGA4TDGUUKYBKGYVORI

POAP_SBT_CONTRACT_ID=CBAY6FCUM5FYSYLXOL7WV7AFNQ27NLA75IBVZ42SSVFZ4FGI22EOFQFX
PASSKEY_FACTORY_CONTRACT_ID=CAKJVPXMH6OAFVROKGY7RNMKONZUASELRMD5BT34JXBWLH3OS23I3VPJ
```
