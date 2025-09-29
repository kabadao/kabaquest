DO $$ BEGIN
    CREATE TYPE "transaction_type" AS ENUM ('faucet', 'return', 'sbt', 'quest', 'other');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "transaction_records"
    ADD COLUMN IF NOT EXISTS "type" "transaction_type";

UPDATE "transaction_records"
SET "type" = 'faucet'
WHERE "type" IS NULL;

ALTER TABLE "transaction_records"
    ALTER COLUMN "type" SET NOT NULL,
    ALTER COLUMN "type" SET DEFAULT 'faucet';

ALTER TABLE "transaction_records"
    ADD COLUMN IF NOT EXISTS "metadata" jsonb;