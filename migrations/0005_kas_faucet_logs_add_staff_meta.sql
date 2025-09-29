-- Add staff metadata to kas_faucet_logs for auditability
ALTER TABLE "kas_faucet_logs" 
  ADD COLUMN IF NOT EXISTS "staff_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "staff_ip_hash" text NULL,
  ADD COLUMN IF NOT EXISTS "staff_ua_hash" text NULL;

