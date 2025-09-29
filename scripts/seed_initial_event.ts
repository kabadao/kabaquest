import { addHours } from "date-fns";
import { eq } from "drizzle-orm";
import {
  contributionPlaceholders,
  contractWallets,
  eventContracts,
  eventParticipants,
  events,
  ipfsAssets,
  kasFaucetLogs,
  passkeyEvents,
  sbtRecords,
  systemContracts,
  transactionRecords,
  userPasskeys,
  users,
} from "@shared/schema";
import { db, pool } from "../server/db";

async function seed() {
  const defaultEventSlug = "kabaquest-summit";
  const existing = await db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.slug, defaultEventSlug))
    .limit(1);

  if (existing.length > 0) {
    console.log("既にシードデータが存在するため、処理をスキップします。");
    return;
  }

  await db.transaction(async (tx) => {
    const [contracts] = await tx
      .insert(systemContracts)
      .values({
        passkeyFactoryId: "PASSKEY_FACTORY_SAMPLE",
        passkeyRegistryId: "PASSKEY_REGISTRY_SAMPLE",
        passkeyPolicyId: "PASSKEY_POLICY_SAMPLE",
        kasContractId: "KAS_CONTRACT_SAMPLE",
        sbtContractId: "SBT_CONTRACT_SAMPLE",
      })
      .returning();

    console.log("system_contracts を登録しました", contracts.id);

    const [user] = await tx
      .insert(users)
      .values({
        email: "demo@kabadao.xyz",
        displayName: "KabaDAO Demo User",
        avatarUrl: "https://example.com/avatar/demo.png",
      })
      .returning();

    const [event] = await tx
      .insert(events)
      .values({
        slug: defaultEventSlug,
        name: "KabaQuest Summit",
        description: "KabaQuest のリリースイベント",
        startAt: new Date(),
        endAt: addHours(new Date(), 6),
      })
      .returning();

    const [eventContract] = await tx
      .insert(eventContracts)
      .values({
        eventId: event.id,
        metadataGatewayUrl: "https://ipfs.example.com",
        faucetAmount: "100.0000000",
        faucetCooldownSecs: 86400,
        sbtMetadataCid: "bafyDemoMetadataCid",
        sbtMetadataSha256: "demo-metadata-sha256",
      })
      .returning();

    console.log("event_contracts を登録しました", eventContract.id);

    const [wallet] = await tx
      .insert(contractWallets)
      .values({
        userId: user.id,
        address: "GDEMOUSERWALLETADDRESS123456789",
        factoryContractId: "PASSKEY_FACTORY_SAMPLE",
      })
      .returning();

    const [passkey] = await tx
      .insert(userPasskeys)
      .values({
        userId: user.id,
        credentialId: "demo-credential-id",
        publicKey: "demo-public-key",
        label: "Demo MacBook",
        deviceInfo: { platform: "macOS", browser: "Chrome" },
      })
      .returning();

    const progress = {
      quest1_wallet_created: true,
      quest2_email_verified: true,
      quest3_nft_minted: true,
      quest4_qr_generated: false,
      quest5_tokens_sent: true,
    };

    const [participant] = await tx
      .insert(eventParticipants)
      .values({
        eventId: event.id,
        userId: user.id,
        contractWalletId: wallet.id,
        questProgress: progress,
        kasBalanceSnapshot: "250.0000000",
        sbtStatus: "minted",
        walletState: "ready",
        completedAt: new Date(),
      })
      .returning();

    await tx.insert(passkeyEvents).values({
      userId: user.id,
      eventId: event.id,
      eventType: "register",
      credentialId: passkey.credentialId,
      result: "success",
      deviceInfo: { platform: "macOS", browser: "Chrome" },
    });

    await tx.insert(kasFaucetLogs).values({
      eventParticipantId: participant.id,
      amount: "100.0000000",
      txHash: "KAS_FAUCET_TX_HASH_DEMO",
      status: "confirmed",
      cooldownUntil: addHours(new Date(), 24),
    });

    const [ipfsMetadata] = await tx
      .insert(ipfsAssets)
      .values({
        cid: "bafyDemoMetadataCid",
        kind: "nft-metadata",
        sha256: "demo-metadata-sha256",
        pinProvider: "pinata",
        pinRequestId: "pinata-request-demo",
      })
      .returning();

    await tx.insert(ipfsAssets).values({
      cid: "bafyDemoImageCid",
      kind: "nft-image",
      sha256: "demo-image-sha256",
      pinProvider: "pinata",
      pinRequestId: "pinata-request-demo-image",
    });

    await tx.insert(sbtRecords).values({
      eventParticipantId: participant.id,
      eventId: event.id,
      tokenId: "SBT-DEMO-0001",
      contractId: "SBT_CONTRACT_SAMPLE",
      metadataCid: ipfsMetadata.cid,
      metadataSha256: ipfsMetadata.sha256,
      txHash: "SBT_TX_HASH_DEMO",
    });

    await tx.insert(transactionRecords).values({
      eventParticipantId: participant.id,
      eventId: event.id,
      assetCode: "KAS",
      fromAddress: "GDEMOFAUCETADDRESS123",
      toAddress: wallet.address,
      amount: "150.0000000",
      transactionHash: "KAS_TX_HASH_DEMO",
      status: "confirmed",
      memo: "Initial quest reward",
    });

    await tx.insert(contributionPlaceholders).values({
      eventParticipantId: participant.id,
      type: "quest",
      points: 50,
      notes: "Quest completion bonus",
    });

    console.log("初期データの投入が完了しました。");
  });
}

seed()
  .catch((error) => {
    console.error("シード処理でエラーが発生しました", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
