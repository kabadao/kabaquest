# Passkey Bindings Workspace

このディレクトリには `stellar contract bindings typescript` で生成した TypeScript クライアントを配置します。

## 例: Smart Wallet バインディングの生成

```bash
bun x stellar contract bindings typescript \
  --wasm ./vendor/passkey-kit/contracts/target/wasm32v1-none/release/smart_wallet.wasm \
  --output shared/passkey-bindings/smart-wallet
```

既にテストネットへアップロード済みの WASM を再利用する場合は、以下のようにハッシュを指定します。

```bash
bun x stellar contract bindings typescript \
  --wasm-hash ${PASSKEY_SMART_WALLET_WASM_HASH} \
  --output shared/passkey-bindings/smart-wallet
```

生成後は `bun install` を実行するとワークスペースとして認識され、サーバから `@passkey-bindings/smart-wallet` のように import できます。

再生成コマンドは `bun run generate:bindings` で実行できるよう `package.json` に定義しています。生成したパッケージの `package.json` に `name`, `version`, `exports` などを追加すると他モジュールから参照しやすくなります。
