-- Migration: add is_admin flag to users
-- Description: Introduce admin privilege flag for staff admin console access control

ALTER TABLE "users"
ADD COLUMN IF NOT EXISTS "is_admin" boolean NOT NULL DEFAULT false;

-- Optional backfill (no-op due to default false)
UPDATE "users" SET "is_admin" = COALESCE("is_admin", false);

