-- Add wallet_state enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'wallet_state') THEN
    CREATE TYPE wallet_state AS ENUM ('pending', 'ready', 'failed');
  END IF;
END $$;

-- Add new columns to event_participants table
ALTER TABLE event_participants
ADD COLUMN IF NOT EXISTS contract_id text,
ADD COLUMN IF NOT EXISTS passkey_id_hash text,
ADD COLUMN IF NOT EXISTS wallet_state wallet_state,
ADD COLUMN IF NOT EXISTS wallet_version text,
ADD COLUMN IF NOT EXISTS code_hash text,
ADD COLUMN IF NOT EXISTS rp_id text,
ADD COLUMN IF NOT EXISTS origin text,
ADD COLUMN IF NOT EXISTS last_verified_at timestamptz;

-- Add new columns to passkey_events table
ALTER TABLE passkey_events
ADD COLUMN IF NOT EXISTS schema_version text,
ADD COLUMN IF NOT EXISTS ip_hash text,
ADD COLUMN IF NOT EXISTS ua_hash text,
ADD COLUMN IF NOT EXISTS exit_code text,
ADD COLUMN IF NOT EXISTS retryable boolean;

-- Add indexes for new columns
CREATE INDEX IF NOT EXISTS event_participants_contract_id_idx
ON event_participants (contract_id);

-- Note: UNIQUE constraints for (user_id, network) and (passkey_id_hash, network)
-- will be added in a future migration when network column is introduced
