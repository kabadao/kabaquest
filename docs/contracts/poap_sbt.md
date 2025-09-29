# poap_sbt コントラクト詳細仕様

最終更新: 2025-09-24  
対象コントラクト: `contracts/poap_sbt`

## 1. 目的と前提条件

### 1.1 役割
- Quest 参加者に POAP (Proof of Attendance Protocol) 形式の **SBT (Soulbound Token)** を付与するコントラクト。
- トークンは譲渡不可で、1 イベントにつき 1 ユーザー 1 枚を原則とする。
- 管理者 (admin) が metadata CID / SHA256 / eventID を設定し、`mint` で配布、証明情報の参照を提供する。

### 1.2 前提
- Soroban + OpenZeppelin Stellar Contracts 0.4.0 準拠。
- SBT はクラシック資産ではなく Soroban コントラクト内で完結する。
- 管理者アカウントは `__constructor` 時に登録され、他のアカウントは mint 権限を持たない。
- メタデータ CID は IPFS (CID v1) を想定し、ベース32形式のバリデーションが実装されている。

### 1.3 想定 CLI / 環境変数
- Stellar CLI (旧 Soroban CLI)
- `scripts/deploy_poap.sh` によりデプロイ/初期化を自動化。
- 主な環境変数: `INIT_ADMIN_ADDRESS`, `INIT_EVENT_ID_HEX`, `INIT_METADATA_CID`, `INIT_METADATA_SHA256`

## 2. コンポーネント構成

```
+------------------+
| Admin (G...)     |        CID / Event Meta
|  - require_auth  |------------------------------+
+--------+---------+                              |
         |                                        |
         v                                        v
+-----------------------+         +------------------------------+
| poap_sbt Contract     |<------->| Storage (owners, metadata)   |
|  - metadata init      |         |  - DataKey::*                |
|  - mint soulbound     |         +------------------------------+
|  - read proofs        |
+----------+------------+
           |
           v
+-----------------------+
| Participant (G...)    |
|  - holds SBT token_id |
+-----------------------+
```

Mermaid 版:
```mermaid
graph TD
  Admin((Admin G...)) -->|require_auth| Contract
  Contract[poap_sbt] -->|write/read| Storage[(Storage DataKey)]
  Contract --> Participant((Participant G...))
  Admin -->|set metadata| Contract
```

## 3. 公開エントリポイント

| 関数名 | 引数 | 認可 | 主なエラー | 説明 |
| --- | --- | --- | --- | --- |
| `__constructor(env, admin)` | `Address` | admin.require_auth() | - | デプロイ時に呼ばれ、管理者アドレスを保存。|
| `init_metadata(env, admin, cid, event_id, sha256)` | `Address`, `String`, `BytesN<16>`, `String` | admin.require_auth() & ensure_admin | `NotAuthorized` | コントラクト全体のメタデータ (CID / EventID / SHA256) を設定。|
| `set_event_meta(env, admin, event_id, cid, sha256)` | `Address`, `BytesN<16>`, `String`, `String` | admin.require_auth() & ensure_admin | `NotAuthorized` | 任意イベントごとのメタデータを更新。|
| `mint(env, caller, event_id, owner, metadata_cid)` | `Address`, `BytesN<16>`, `Address`, `String` | caller.require_auth() & ensure_admin | `MetadataCidInvalid`, `AlreadyClaimed`, `NotAuthorized` | 参加者へ SBT を発行。CID は CID v1 形式のみ許可。|
| `has_claimed(env, event_id, owner)` | `BytesN<16>`, `Address` | なし | - | 指定イベントで owner が既にクレーム済みか判定。|
| `get_metadata(env, token_id)` | `BytesN<32>` | なし | `TokenNotFound` | token_id に紐づくメタデータを取得。revoked 情報は未使用 (false 固定)。|
| `get_owner(env, token_id)` | `BytesN<32>` | なし | `TokenNotFound` | token_id の所有者アドレスを取得。|
| `get_proof(env, event_id, owner)` | `BytesN<16>`, `Address` | なし | `TokenNotFound` | event_id + owner から token_id を導出し、ProofView を返す。|
| `transfer` / `transfer_from` / `approve` / `approve_for_all` | - | - | `TransfersDisabled`, `ApprovalsDisabled` | 全て `panic_with_error!` で拒否。譲渡不可。|

### 3.1 引数詳細（invoke 時）

#### __constructor
| 引数 | 型 | 説明 | CLI 指定例 |
| --- | --- | --- | --- |
| `admin` | `Address` | 初期管理者 (`G...`)。`require_auth()` が行われる。 | `--admin "$INIT_ADMIN_ADDRESS"` |

#### init_metadata
| 引数 | 型 | 説明 | CLI 指定例 |
| --- | --- | --- | --- |
| `admin` | `Address` | 管理者。 | `--admin "$INIT_ADMIN_ADDRESS"` |
| `cid` | `String` | コントラクト全体のメタデータ CIDv1。 | `--cid "$INIT_METADATA_CID"` |
| `event_id` | `BytesN<16>` | デフォルトイベント ID。 | `--event-id "$INIT_EVENT_ID_HEX"` |
| `sha256` | `String` | メタデータの SHA256 ハッシュ。 | `--sha256 "$INIT_METADATA_SHA256"` |

#### set_event_meta
| 引数 | 型 | 説明 | CLI 指定例 |
| --- | --- | --- | --- |
| `admin` | `Address` | 管理者。 | `--admin "$ADMIN_ADDRESS"` |
| `event_id` | `BytesN<16>` | 対象イベント ID。 | `--event-id "$EVENT_ID_HEX"` |
| `cid` | `String` | イベント専用メタデータ CID。 | `--cid "bafy..."` |
| `sha256` | `String` | メタデータのハッシュ。 | `--sha256 "abc123..."` |

#### mint
| 引数 | 型 | 説明 | CLI 指定例 |
| --- | --- | --- | --- |
| `caller` | `Address` | 管理者。`require_auth()` される。 | `--caller "$ADMIN_ADDRESS"` |
| `event_id` | `BytesN<16>` | 対象イベント ID。 | `--event-id "$EVENT_ID_HEX"` |
| `owner` | `Address` | SBT を受け取るアカウント (`G...`)。 | `--owner "$PARTICIPANT_ADDRESS"` |
| `metadata_cid` | `String` | 発行する SBT の CID。CIDv1 形式のみ許可。 | `--metadata-cid "bafy..."` |

#### has_claimed
| 引数 | 型 | 説明 | CLI 指定例 |
| --- | --- | --- | --- |
| `event_id` | `BytesN<16>` | イベント ID。 | `--event-id "$EVENT_ID_HEX"` |
| `owner` | `Address` | 確認対象。 | `--owner "$PARTICIPANT_ADDRESS"` |

#### get_metadata / get_owner / get_proof
- `token_id` は `BytesN<32>`。`mint` 時の戻り値を使用。
- `get_proof` は `event_id` + `owner` から token_id を再計算する。

#### transfer 系 (無効化された API)
- いずれも呼び出すと `PoapSbtError::TransfersDisabled` または `ApprovalsDisabled` を返して終了する。

## 4. 内部モジュール構成

| モジュール | 役割 |
| --- | --- |
| `lib.rs` | コントラクト本体。公開エントリポイントを実装。|
| `storage.rs` | ストレージ read/write ラッパ。admin/owner/metadata/event meta/claims を管理。|
| `types.rs` | `DataKey`, `TokenMetadata`, `MetadataView`, `ProofView`, `EventMeta` を定義。|
| `policy.rs` | 認可 (`ensure_admin`)、CID バリデーション、token_id 生成、重複チェック。|
| `events.rs` | `MintedEvent` と `emit_minted` ヘルパ。|
| `error.rs` | `PoapSbtError` 列挙。譲渡不可や認可エラーを表現。|
| `constants.rs` | CID v1 バリデーションに必要な定数を定義。|
| `metadata.rs` | (必要に応じ) 追加メタデータユーティリティ。|

## 5. ストレージ構造

| DataKey | 型 | 説明 |
| --- | --- | --- |
| `Admin` | `Address` | 管理者アドレス。|
| `Owner(token_id)` | `Address` | token_id の所有者。|
| `TokenMetadata(token_id)` | `TokenMetadata` | SBT 発行時のメタデータ。|
| `ClaimsPerEvent(event_id, owner)` | `bool` | イベントごとに owner が mint 済みか。
| `EventMeta(event_id)` | `EventMeta` (CID, SHA256) | イベント専用のメタデータ。
| `ContractMetaCid` | `String` | コントラクト全体のメタデータ CID。
| `ContractEventId` | `BytesN<16>` | デフォルトイベント ID。
| `ContractMetaSha256` | `String` | 全体メタデータの SHA256。

## 6. イベント

| イベント | フィールド | 説明 |
| --- | --- | --- |
| `MintedEvent` | `kind`, `event_id`, `owner`, `token_id`, `metadata_cid`, `issued_at` | SBT 発行時に発行。`kind` は `symbol_short!("minted")`。|

## 7. エラーコード (`PoapSbtError`)

| コード | 定数値 | 意味 |
| --- | --- | --- |
| `TransfersDisabled` | 1 | SBT の譲渡は不可。|
| `ApprovalsDisabled` | 2 | 承認関連 API は無効。|
| `AlreadyClaimed` | 3 | イベントで既にクレーム済み。|
| `MetadataCidInvalid` | 4 | CID が無効 (CIDv1 判定失敗)。|
| `TokenNotFound` | 5 | 指定した token_id が存在しない。|
| `NotAuthorized` | 6 | 管理者チェックに失敗。|

## 8. 運用フロー

### 8.1 初期化 (デプロイ)
1. `scripts/deploy_poap.sh` を実行し、WASM ビルド/最適化/アップロードを行う。
2. `__constructor` により管理者を登録 (`--admin <G...>` + require_auth)。
3. `init_metadata` および `set_event_meta` でデフォルトメタデータを設定 (任意)。

ASCII シーケンス:
```
Admin -> Contract : __constructor(admin)
Contract -> Storage : write_admin
Admin -> Contract : init_metadata(cid, event_id, sha256)
Contract -> Storage : write_contract_meta_*
```

### 8.2 Mint フロー
1. 管理者が `mint` を呼び出し、イベント ID / owner / metadata CID を指定。
2. `validate_cid_v1` で CID をチェック。
3. `validate_not_claimed` と所有者 token 重複チェック。
4. token_id を `sha256(event_id || owner_xdr)` で生成。
5. `write_owner`, `write_metadata`, `write_claimed` を更新。
6. `MintedEvent` を発行し、token_id を返す。

### 8.3 Claim 状態確認
- `has_claimed` でイベント×owner の bool を取得。
- `get_proof` で token_id やメタデータを検証用に取得。

### 8.4 譲渡拒否
- `transfer` / `transfer_from` / `approve` / `approve_for_all` は全て `panic_with_error!(TransfersDisabled / ApprovalsDisabled)`。
- 誤って呼ばれても SBT は移転しない。

## 9. CLI 実行例

### 9.1 デプロイ & 管理者登録 (scripts/deploy_poap.sh)
```bash
./scripts/deploy_poap.sh \
  NETWORK=testnet \
  SOURCE=sbt_issuer \
  SIGN_WITH_KEY=sbt_issuer \
  INIT_ADMIN_ADDRESS=GADMIN... \
  INIT_EVENT_ID_HEX=00000000000000000000000000000000 \
  INIT_METADATA_CID=bafy... \
  INIT_METADATA_SHA256=demo-metadata-sha256
```
- `SOURCE` / `SIGN_WITH_KEY`: `stellar keys` に登録したエイリアスまたはシークレット。
- `INIT_ADMIN_ADDRESS`: 管理者 G...。設定しない場合は `SOURCE` の公開鍵を解決。
- `INIT_EVENT_ID_HEX`: 既定イベント ID (16 byte)。
- `INIT_METADATA_CID`, `INIT_METADATA_SHA256`: メタデータ参照。

### 9.2 metadata 初期化
```bash
stellar contract invoke \
  --id "$POAP_SBT_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$ADMIN_ALIAS" \
  --sign-with-key "$ADMIN_ALIAS" \
  -- init-metadata \
  --admin "$ADMIN_ADDRESS" \
  --cid "$CID" \
  --event-id "$EVENT_ID_HEX" \
  --sha256 "$SHA256"
```
- `--admin`: 管理者 (`G...`)。
- `--cid`: CIDv1 文字列。
- `--event-id`: 16 byte hex。
- `--sha256`: メタデータの SHA256。

### 9.3 イベントメタ更新
```bash
stellar contract invoke \
  --id "$POAP_SBT_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$ADMIN_ALIAS" \
  --sign-with-key "$ADMIN_ALIAS" \
  -- set-event-meta \
  --admin "$ADMIN_ADDRESS" \
  --event-id "$EVENT_ID_HEX" \
  --cid "$CID" \
  --sha256 "$SHA256"
```
- `--event-id`: 更新対象イベント。
- `--cid` / `--sha256`: 新しいメタデータ。

### 9.4 mint (SBT 発行)
```bash
stellar contract invoke \
  --id "$POAP_SBT_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --source-account "$ADMIN_ALIAS" \
  --sign-with-key "$ADMIN_ALIAS" \
  -- mint \
  --caller "$ADMIN_ADDRESS" \
  --event-id "$EVENT_ID_HEX" \
  --owner "$PARTICIPANT_ADDRESS" \
  --metadata-cid "$CID"
```
- `--caller`: 管理者。
- `--owner`: SBT を受け取る参加者。
- `--metadata-cid`: SBT 用 CID (CIDv1)。

### 9.5 所有確認
```bash
stellar contract invoke \
  --id "$POAP_SBT_CONTRACT_ID" \
  --network testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- get-owner \
  --token-id "$TOKEN_ID_HEX"
```
- `TOKEN_ID_HEX` は `mint` の戻り値 (BytesN<32>)。

## 10. テスト参照

| テスト | 内容 |
| --- | --- |
| `test::mint_success` | 正常な mint、owner/metadata/イベント記録の検証。|
| `test::mint_already_claimed` | 既にクレーム済みの場合のエラー。|
| `test::cid_validation` | CID v1 形式のバリデーション。|
| `test::admin_required` | 認可が無い場合に `NotAuthorized` を発生させる。|

## 11. 更新手順・チェックリスト

1. コントラクトのストレージキーやエントリポイントに変更があれば本書の該当章を更新。
2. 新しいイベントやエラーを追加した場合は表に追記。
3. metadata / event meta の仕様変更時は CLI 例とユースケース集を更新。
4. `scripts/deploy_poap.sh` のオプションが変わった場合、本書の CLI 例を同期。
5. 他ドキュメント (`docs/passkey_kas_integration.md` 等) とのリンク整合性をチェック。

## 12. 用語

| 用語 | 説明 |
| --- | --- |
| SBT | Soulbound Token。譲渡不可のトークン。|
| CID | Content Identifier (IPFS)。CID v1 が前提。|
| Event ID | `BytesN<16>`。イベントを識別する 16 byte。|
| ProofView | イベント/owner から導出される証明情報 (token_id, CID, issued_at)。|

---
本ドキュメントに関する不明点は `contracts/poap_sbt/src/` の実装および `scripts/deploy_poap.sh` を参照してください。
