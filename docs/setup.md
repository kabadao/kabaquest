### セットアップ

#### 前提

- Node.js >= 18 / Bun >= 1.0
- Docker（任意: Postgres をコンテナ実行する場合）

#### 初期化

```bash
git clone --recurse-submodules <repo>
cd <repo>

bun install
cp .env.example .env
# 必須値を設定（docs/env.md 参照）

# DB を Docker で起動する場合
docker compose up -d db

# マイグレーションと初期データ
bun run db:migrate
bun run db:seed
```

#### 開発

```bash
bun run dev
# 既定ポート: 5000 （PORT 変更可）
# http://localhost:5000 で API + クライアント
```

#### ビルド / 本番

```bash
bun run build
bun run start   # dist/index.js を起動
```

#### サブモジュール（passkey-kit）

```bash
git submodule update --init --recursive
```

#### 代表スクリプト

```bash
bun run dev        # 開発（Express + Vite）
bun run build      # クライアント: Vite / サーバ: esbuild
bun run start      # 本番
bun run check      # 型チェック
bun run db:migrate # マイグレーション
bun run db:seed    # 初期データ
```

#### 参考

- エントリ: `server/index.ts`、ルーティング: `server/routes.ts`
- クライアント入口: `client/src/main.tsx`, `client/src/App.tsx`
- Passkey 連携: `client/src/components/PasskeyAuth.tsx`, `client/src/lib/passkeyKit.ts`, `server/passkeyServer.ts`
