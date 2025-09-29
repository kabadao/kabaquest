-- Add network column and unique constraints scoped by network
ALTER TABLE event_participants
ADD COLUMN IF NOT EXISTS network text NOT NULL DEFAULT 'testnet';

-- Backfill existing rows default is handled by DEFAULT; ensure not null is enforced
ALTER TABLE event_participants
ALTER COLUMN network SET NOT NULL;

-- Unique constraints
CREATE UNIQUE INDEX IF NOT EXISTS event_participants_user_network_unique
ON event_participants (user_id, network);

CREATE UNIQUE INDEX IF NOT EXISTS event_participants_passkey_hash_network_unique
ON event_participants (passkey_id_hash, network);

