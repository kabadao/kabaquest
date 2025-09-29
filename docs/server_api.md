### サーバ API 一覧（主要）

注: 実装は `server/routes.ts` および `server/controllers/tokenReturnController.ts`。

#### Passkey 認証

- `POST /api/passkey/register/begin`
  - 返却: `{ userId, ...PublicKeyCredentialCreationOptionsJSON }`
- `POST /api/passkey/register/complete`
  - 入力: `{ userId, credential }`
  - 返却: `{ verified, participant, wallet, authToken }`
- `POST /api/passkey/authenticate/begin`
  - 入力: `{ userId? , credentialId? }`
  - 返却: `{ userId, ...PublicKeyCredentialRequestOptionsJSON }`
- `POST /api/passkey/authenticate/complete`
  - 入力: `{ userId, credential }`
  - 返却: `{ verified, credentialId, participant, wallet, authToken }`
- `POST /api/passkeys/log`
  - 入力: `{ eventType, result, credentialId, deviceInfo? }`

#### 参加者 / ウォレット

- `POST /api/participant/email`
  - 入力: `{ participantId, email }`
  - 返却: `{ success, participant }`
- `GET /api/participant/:id`
  - 返却: `participant`
- `GET /api/passkey/wallet-status`
  - クエリ: `userId` or `credentialId`
  - 返却: `{ contractId, state, version, codeHash, lastVerifiedAt }`

#### KAS 返却（Token Return）

（コントローラ: `server/controllers/tokenReturnController.ts`、ベースパス `/api/token-return`）

- `GET /api/token-return/balance`
  - 認証: Participant JWT（Bearer or `?token=`）
  - クエリ: `participantId?`
  - 返却: `{ tokenContractId, balanceKas, minimumAmountKas, sponsorAddress? }`
- `POST /api/token-return/transfer`
  - 認証: Participant JWT
  - 入力: `{ participantId?, amountKas, memo?, signedXdr? | signedInvocation? }`
  - 返却: `{ ok, transaction, participant }`
- `GET /api/token-return/history`
  - 認証: Participant JWT
  - クエリ: `participantId?, limit?`
  - 返却: `{ logs }`

#### KAS（管理/デバッグの例）

- `GET /api/kas/debug`
  - 返却: `{ controllerId, defaultEventId, clientMode }`

#### 運用（/ops）

- `POST /ops/passkey/reconcile`
  - 入力: `{ userId, credentialId? }`
  - 返却: `{ success, wallet: { state, contractId, ... }, reconciledAt }`
- `POST /ops/passkey/verify`
  - 入力: `{ userId? , credentialId? }`
  - 返却: `{ success, verified, wallet, verifiedAt }`

備考:

- 入出力の厳密な型は実装参照。バリデーションは zod を使用。
- 参加者エンドポイントは JWT により `participantId` を強制整合。
