import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const sbtStatusEnum = pgEnum("sbt_status", ["none", "minted", "revoked"]);
export const walletStateEnum = pgEnum("wallet_state", ["pending", "ready", "failed"]);
export const passkeyEventTypeEnum = pgEnum("passkey_event_type", ["register", "authenticate"]);
export const passkeyEventResultEnum = pgEnum("passkey_event_result", ["success", "failure"]);
export const kasFaucetStatusEnum = pgEnum("kas_faucet_status", ["pending", "confirmed", "failed"]);
export const ipfsAssetKindEnum = pgEnum("ipfs_asset_kind", ["nft-metadata", "nft-image", "document"]);
export const contributionTypeEnum = pgEnum("contribution_type", ["quest", "workshop", "bonus", "other"]);
export const transactionStatusEnum = pgEnum("transaction_status", ["pending", "confirmed", "failed"]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email"),
    displayName: varchar("display_name", { length: 255 }).notNull(),
    avatarUrl: text("avatar_url"),
    isAdmin: boolean("is_admin").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  },
  (table) => ({
    emailUniqueNotNull: uniqueIndex("users_email_unique_not_null")
      .on(sql`lower(${table.email})`)
      .where(sql`${table.email} IS NOT NULL`),
  })
);

export const systemContracts = pgTable("system_contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  passkeyFactoryId: text("passkey_factory_id").notNull(),
  passkeyRegistryId: text("passkey_registry_id").notNull(),
  passkeyPolicyId: text("passkey_policy_id").notNull(),
  kasContractId: text("kas_contract_id").notNull(),
  sbtContractId: text("sbt_contract_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userPasskeys = pgTable(
  "user_passkeys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    credentialId: text("credential_id").notNull(),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    label: varchar("label", { length: 120 }),
    deviceInfo: jsonb("device_info").notNull().default(sql`'{}'::jsonb`),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => ({
    credentialIdUnique: uniqueIndex("user_passkeys_credential_id_unique").on(table.credentialId),
    userIdIdx: index("user_passkeys_user_id_idx").on(table.userId),
  })
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 64 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    slugUnique: uniqueIndex("events_slug_unique").on(table.slug),
  })
);

export const eventContracts = pgTable(
  "event_contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }).notNull(),
    metadataGatewayUrl: text("metadata_gateway_url"),
    faucetAmount: numeric("faucet_amount", { precision: 18, scale: 7 }).notNull(),
    faucetCooldownSecs: integer("faucet_cooldown_secs").notNull(),
    sbtMetadataCid: text("sbt_metadata_cid"),
    sbtMetadataSha256: text("sbt_metadata_sha256"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    eventUnique: uniqueIndex("event_contracts_event_unique").on(table.eventId),
  })
);

export const contractWallets = pgTable(
  "contract_wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    address: text("address").notNull(),
    factoryContractId: text("factory_contract_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => ({
    userUnique: uniqueIndex("contract_wallets_user_unique").on(table.userId),
    addressUnique: uniqueIndex("contract_wallets_address_unique").on(table.address),
  })
);

export const eventParticipants = pgTable(
  "event_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    contractWalletId: uuid("contract_wallet_id")
      .references(() => contractWallets.id, { onDelete: "set null" }),
    contractId: text("contract_id"),
    passkeyIdHash: text("passkey_id_hash"),
    network: text("network").notNull().default('testnet'),
    walletState: walletStateEnum("wallet_state").notNull(),
    walletVersion: text("wallet_version"),
    codeHash: text("code_hash"),
    rpId: text("rp_id"),
    origin: text("origin"),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    questProgress: jsonb("quest_progress").notNull().default(sql`'{}'::jsonb`),
    kasBalanceSnapshot: numeric("kas_balance_snapshot", { precision: 18, scale: 7 })
      .notNull()
      .default(sql`0`),
    sbtStatus: sbtStatusEnum("sbt_status").notNull().default("none"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    eventUserUnique: uniqueIndex("event_participants_event_user_unique").on(table.eventId, table.userId),
    contractWalletIdx: index("event_participants_contract_wallet_idx").on(table.contractWalletId),
    contractIdIdx: index("event_participants_contract_id_idx").on(table.contractId),
    userNetworkUnique: uniqueIndex("event_participants_user_network_unique").on(table.userId, table.network),
    passkeyHashNetworkUnique: uniqueIndex("event_participants_passkey_hash_network_unique").on(table.passkeyIdHash, table.network),
  })
);

export const passkeyEvents = pgTable(
  "passkey_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    eventType: passkeyEventTypeEnum("event_type").notNull(),
    credentialId: text("credential_id").notNull(),
    result: passkeyEventResultEnum("result").notNull(),
    schemaVersion: text("schema_version"),
    ipHash: text("ip_hash"),
    uaHash: text("ua_hash"),
    errorCode: text("error_code"),
    exitCode: text("exit_code"),
    retryable: boolean("retryable"),
    deviceInfo: jsonb("device_info").notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userCreatedAtIdx: index("passkey_events_user_created_at_idx").on(table.userId, table.createdAt),
  })
);

export const kasFaucetLogs = pgTable(
  "kas_faucet_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventParticipantId: uuid("event_participant_id")
      .references(() => eventParticipants.id, { onDelete: "cascade" })
      .notNull(),
    amount: numeric("amount", { precision: 18, scale: 7 }).notNull(),
    txHash: text("tx_hash").notNull(),
    status: kasFaucetStatusEnum("status").notNull().default("pending"),
    staffId: uuid("staff_id").references(() => users.id, { onDelete: "set null" }),
    staffIpHash: text("staff_ip_hash"),
    staffUaHash: text("staff_ua_hash"),
    cooldownUntil: timestamp("cooldown_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    participantIdx: index("kas_faucet_logs_participant_idx").on(table.eventParticipantId),
  })
);

export const transactionTypeEnum = pgEnum("transaction_type", ["faucet", "return", "sbt", "quest", "other"]);

export const transactionRecords = pgTable("transaction_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventParticipantId: uuid("event_participant_id")
    .references(() => eventParticipants.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }).notNull(),
  assetCode: varchar("asset_code", { length: 16 }).notNull().default("KAS"),
  type: transactionTypeEnum("type").notNull().default("faucet"),
  fromAddress: text("from_address").notNull(),
  toAddress: text("to_address").notNull(),
  amount: numeric("amount", { precision: 18, scale: 7 }).notNull(),
  transactionHash: text("transaction_hash").notNull(),
  status: transactionStatusEnum("status").notNull().default("pending"),
  memo: text("memo"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sbtRecords = pgTable(
  "sbt_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventParticipantId: uuid("event_participant_id")
      .references(() => eventParticipants.id, { onDelete: "cascade" })
      .notNull(),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }).notNull(),
    tokenId: text("token_id").notNull(),
    contractId: text("contract_id").notNull(),
    metadataCid: text("metadata_cid").notNull(),
    metadataSha256: text("metadata_sha256").notNull(),
    txHash: text("tx_hash"),
    mintedAt: timestamp("minted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokeReason: text("revoke_reason"),
  },
  (table) => ({
    eventTokenUnique: uniqueIndex("sbt_records_event_token_unique").on(table.eventId, table.tokenId),
    eventIdx: index("sbt_records_event_idx").on(table.eventId),
  })
);

export const ipfsAssets = pgTable(
  "ipfs_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cid: text("cid").notNull(),
    kind: ipfsAssetKindEnum("kind").notNull(),
    sha256: text("sha256").notNull(),
    pinProvider: text("pin_provider"),
    pinRequestId: text("pin_request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    unpinnedAt: timestamp("unpinned_at", { withTimezone: true }),
  },
  (table) => ({
    cidUnique: uniqueIndex("ipfs_assets_cid_unique").on(table.cid),
  })
);

export const contributionPlaceholders = pgTable(
  "contribution_placeholders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventParticipantId: uuid("event_participant_id")
      .references(() => eventParticipants.id, { onDelete: "cascade" })
      .notNull(),
    type: contributionTypeEnum("type").notNull().default("quest"),
    points: integer("points").notNull().default(0),
    notes: text("notes"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    eventParticipantIdx: index("contribution_placeholders_participant_idx").on(table.eventParticipantId),
  })
);

export const usersRelations = relations(users, ({ many }) => ({
  passkeys: many(userPasskeys),
  contractWallets: many(contractWallets),
  eventParticipants: many(eventParticipants),
  passkeyEvents: many(passkeyEvents),
}));

export const userPasskeysRelations = relations(userPasskeys, ({ one }) => ({
  user: one(users, {
    fields: [userPasskeys.userId],
    references: [users.id],
  }),
}));

export const eventsRelations = relations(events, ({ many }) => ({
  participants: many(eventParticipants),
  contracts: many(eventContracts),
  passkeyEvents: many(passkeyEvents),
  transactions: many(transactionRecords),
  sbtRecords: many(sbtRecords),
}));

export const eventContractsRelations = relations(eventContracts, ({ one }) => ({
  event: one(events, {
    fields: [eventContracts.eventId],
    references: [events.id],
  }),
}));

export const contractWalletsRelations = relations(contractWallets, ({ one, many }) => ({
  user: one(users, {
    fields: [contractWallets.userId],
    references: [users.id],
  }),
  participants: many(eventParticipants),
}));

export const eventParticipantsRelations = relations(eventParticipants, ({ one, many }) => ({
  event: one(events, {
    fields: [eventParticipants.eventId],
    references: [events.id],
  }),
  user: one(users, {
    fields: [eventParticipants.userId],
    references: [users.id],
  }),
  contractWallet: one(contractWallets, {
    fields: [eventParticipants.contractWalletId],
    references: [contractWallets.id],
  }),
  faucetLogs: many(kasFaucetLogs),
  transactions: many(transactionRecords),
  sbtRecords: many(sbtRecords),
  contributions: many(contributionPlaceholders),
}));

export const passkeyEventsRelations = relations(passkeyEvents, ({ one }) => ({
  user: one(users, {
    fields: [passkeyEvents.userId],
    references: [users.id],
  }),
  event: one(events, {
    fields: [passkeyEvents.eventId],
    references: [events.id],
  }),
}));

export const kasFaucetLogsRelations = relations(kasFaucetLogs, ({ one }) => ({
  eventParticipant: one(eventParticipants, {
    fields: [kasFaucetLogs.eventParticipantId],
    references: [eventParticipants.id],
  }),
}));

export const transactionRecordsRelations = relations(transactionRecords, ({ one }) => ({
  eventParticipant: one(eventParticipants, {
    fields: [transactionRecords.eventParticipantId],
    references: [eventParticipants.id],
  }),
  event: one(events, {
    fields: [transactionRecords.eventId],
    references: [events.id],
  }),
}));

export const sbtRecordsRelations = relations(sbtRecords, ({ one }) => ({
  eventParticipant: one(eventParticipants, {
    fields: [sbtRecords.eventParticipantId],
    references: [eventParticipants.id],
  }),
  event: one(events, {
    fields: [sbtRecords.eventId],
    references: [events.id],
  }),
}));

export const contributionPlaceholdersRelations = relations(contributionPlaceholders, ({ one }) => ({
  eventParticipant: one(eventParticipants, {
    fields: [contributionPlaceholders.eventParticipantId],
    references: [eventParticipants.id],
  }),
}));

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  lastLoginAt: true,
});

export const insertUserPasskeySchema = createInsertSchema(userPasskeys).omit({
  id: true,
  createdAt: true,
  revokedAt: true,
});

export const insertEventSchema = createInsertSchema(events).omit({
  id: true,
  createdAt: true,
});

export const insertEventContractSchema = createInsertSchema(eventContracts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertContractWalletSchema = createInsertSchema(contractWallets).omit({
  id: true,
  createdAt: true,
  revokedAt: true,
});

export const insertEventParticipantSchema = createInsertSchema(eventParticipants).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
});

export const insertPasskeyEventSchema = createInsertSchema(passkeyEvents).omit({
  id: true,
  createdAt: true,
});

export const insertKasFaucetLogSchema = createInsertSchema(kasFaucetLogs).omit({
  id: true,
  createdAt: true,
});

export const insertTransactionRecordSchema = createInsertSchema(transactionRecords).omit({
  id: true,
  createdAt: true,
});

export const insertSbtRecordSchema = createInsertSchema(sbtRecords).omit({
  id: true,
  mintedAt: true,
  revokedAt: true,
});

export const insertIpfsAssetSchema = createInsertSchema(ipfsAssets).omit({
  id: true,
  createdAt: true,
  pinnedAt: true,
  unpinnedAt: true,
});

export const insertContributionPlaceholderSchema = createInsertSchema(contributionPlaceholders).omit({
  id: true,
  recordedAt: true,
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type SystemContract = typeof systemContracts.$inferSelect;
export type NewSystemContract = typeof systemContracts.$inferInsert;

export type UserPasskey = typeof userPasskeys.$inferSelect;
export type NewUserPasskey = typeof userPasskeys.$inferInsert;

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

export type EventContract = typeof eventContracts.$inferSelect;
export type NewEventContract = typeof eventContracts.$inferInsert;

export type ContractWallet = typeof contractWallets.$inferSelect;
export type NewContractWallet = typeof contractWallets.$inferInsert;

export type EventParticipant = typeof eventParticipants.$inferSelect;
export type NewEventParticipant = typeof eventParticipants.$inferInsert;

export type PasskeyEvent = typeof passkeyEvents.$inferSelect;
export type NewPasskeyEvent = typeof passkeyEvents.$inferInsert;

export type KasFaucetLog = typeof kasFaucetLogs.$inferSelect;
export type NewKasFaucetLog = typeof kasFaucetLogs.$inferInsert;

export type TransactionRecord = typeof transactionRecords.$inferSelect;
export type NewTransactionRecord = typeof transactionRecords.$inferInsert;

export type SbtRecord = typeof sbtRecords.$inferSelect;
export type NewSbtRecord = typeof sbtRecords.$inferInsert;

export type IpfsAsset = typeof ipfsAssets.$inferSelect;
export type NewIpfsAsset = typeof ipfsAssets.$inferInsert;

export type ContributionPlaceholder = typeof contributionPlaceholders.$inferSelect;
export type NewContributionPlaceholder = typeof contributionPlaceholders.$inferInsert;

export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertUserPasskey = z.infer<typeof insertUserPasskeySchema>;
export type InsertEvent = z.infer<typeof insertEventSchema>;
export type InsertEventContract = z.infer<typeof insertEventContractSchema>;
export type InsertContractWallet = z.infer<typeof insertContractWalletSchema>;
export type InsertEventParticipant = z.infer<typeof insertEventParticipantSchema>;
export type InsertPasskeyEvent = z.infer<typeof insertPasskeyEventSchema>;
export type InsertKasFaucetLog = z.infer<typeof insertKasFaucetLogSchema>;
export type InsertTransactionRecord = z.infer<typeof insertTransactionRecordSchema>;
export type InsertSbtRecord = z.infer<typeof insertSbtRecordSchema>;
export type InsertIpfsAsset = z.infer<typeof insertIpfsAssetSchema>;
export type InsertContributionPlaceholder = z.infer<typeof insertContributionPlaceholderSchema>;
