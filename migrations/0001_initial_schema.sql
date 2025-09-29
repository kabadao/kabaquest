CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Drop legacy mock tables if they exist
DROP TABLE IF EXISTS transaction_records CASCADE;
DROP TABLE IF EXISTS nft_records CASCADE;
DROP TABLE IF EXISTS quest_participants CASCADE;

-- Enums
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sbt_status') THEN
    CREATE TYPE sbt_status AS ENUM ('none', 'minted', 'revoked');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'passkey_event_type') THEN
    CREATE TYPE passkey_event_type AS ENUM ('register', 'authenticate');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'passkey_event_result') THEN
    CREATE TYPE passkey_event_result AS ENUM ('success', 'failure');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'kas_faucet_status') THEN
    CREATE TYPE kas_faucet_status AS ENUM ('pending', 'confirmed', 'failed');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ipfs_asset_kind') THEN
    CREATE TYPE ipfs_asset_kind AS ENUM ('nft-metadata', 'nft-image', 'document');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'contribution_type') THEN
    CREATE TYPE contribution_type AS ENUM ('quest', 'workshop', 'bonus', 'other');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'transaction_status') THEN
    CREATE TYPE transaction_status AS ENUM ('pending', 'confirmed', 'failed');
  END IF;
END $$;

-- Tables
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  display_name varchar(255) NOT NULL,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_not_null
  ON users (lower(email))
  WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS system_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  passkey_factory_id text NOT NULL,
  passkey_registry_id text NOT NULL,
  passkey_policy_id text NOT NULL,
  kas_contract_id text NOT NULL,
  sbt_contract_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_passkeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id text NOT NULL,
  public_key text NOT NULL,
  counter integer NOT NULL DEFAULT 0,
  label varchar(120),
  device_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS user_passkeys_credential_id_unique
  ON user_passkeys (credential_id);

CREATE INDEX IF NOT EXISTS user_passkeys_user_id_idx
  ON user_passkeys (user_id);

CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(64) NOT NULL,
  name varchar(255) NOT NULL,
  description text,
  start_at timestamptz,
  end_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS events_slug_unique
  ON events (slug);

CREATE TABLE IF NOT EXISTS event_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  metadata_gateway_url text,
  faucet_amount numeric(18,7) NOT NULL,
  faucet_cooldown_secs integer NOT NULL,
  sbt_metadata_cid text,
  sbt_metadata_sha256 text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS event_contracts_event_unique
  ON event_contracts (event_id);

CREATE TABLE IF NOT EXISTS contract_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address text NOT NULL,
  factory_contract_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS contract_wallets_user_unique
  ON contract_wallets (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS contract_wallets_address_unique
  ON contract_wallets (address);

CREATE TABLE IF NOT EXISTS event_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contract_wallet_id uuid REFERENCES contract_wallets(id) ON DELETE SET NULL,
  quest_progress jsonb NOT NULL DEFAULT '{}'::jsonb,
  kas_balance_snapshot numeric(18,7) NOT NULL DEFAULT 0,
  sbt_status sbt_status NOT NULL DEFAULT 'none',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS event_participants_event_user_unique
  ON event_participants (event_id, user_id);

CREATE INDEX IF NOT EXISTS event_participants_contract_wallet_idx
  ON event_participants (contract_wallet_id);

CREATE TABLE IF NOT EXISTS passkey_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  event_type passkey_event_type NOT NULL,
  credential_id text NOT NULL,
  result passkey_event_result NOT NULL,
  error_code text,
  device_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS passkey_events_user_created_at_idx
  ON passkey_events (user_id, created_at);

CREATE TABLE IF NOT EXISTS kas_faucet_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_participant_id uuid NOT NULL REFERENCES event_participants(id) ON DELETE CASCADE,
  amount numeric(18,7) NOT NULL,
  tx_hash text NOT NULL,
  status kas_faucet_status NOT NULL DEFAULT 'pending',
  cooldown_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS kas_faucet_logs_participant_idx
  ON kas_faucet_logs (event_participant_id);

CREATE TABLE IF NOT EXISTS transaction_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_participant_id uuid NOT NULL REFERENCES event_participants(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  asset_code varchar(16) NOT NULL DEFAULT 'KAS',
  from_address text NOT NULL,
  to_address text NOT NULL,
  amount numeric(18,7) NOT NULL,
  transaction_hash text NOT NULL,
  status transaction_status NOT NULL DEFAULT 'pending',
  memo text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sbt_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_participant_id uuid NOT NULL REFERENCES event_participants(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  token_id text NOT NULL,
  contract_id text NOT NULL,
  metadata_cid text NOT NULL,
  metadata_sha256 text NOT NULL,
  tx_hash text,
  minted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoke_reason text
);

CREATE UNIQUE INDEX IF NOT EXISTS sbt_records_event_token_unique
  ON sbt_records (event_id, token_id);

CREATE INDEX IF NOT EXISTS sbt_records_event_idx
  ON sbt_records (event_id);

CREATE TABLE IF NOT EXISTS ipfs_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cid text NOT NULL,
  kind ipfs_asset_kind NOT NULL,
  sha256 text NOT NULL,
  pin_provider text,
  pin_request_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  pinned_at timestamptz,
  unpinned_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS ipfs_assets_cid_unique
  ON ipfs_assets (cid);

CREATE TABLE IF NOT EXISTS contribution_placeholders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_participant_id uuid NOT NULL REFERENCES event_participants(id) ON DELETE CASCADE,
  type contribution_type NOT NULL DEFAULT 'quest',
  points integer NOT NULL DEFAULT 0,
  notes text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contribution_placeholders_participant_idx
  ON contribution_placeholders (event_participant_id);
