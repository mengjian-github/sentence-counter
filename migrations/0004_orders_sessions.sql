-- The columns backend/api.mjs's fulfillment (recordOrderEffect) writes on
-- orders, plus the shipsite_sessions / shipsite_auth_identities tables the
-- platform auth module (lib/shipsite-auth.mjs) writes and /api/auth/me and
-- /api/auth/logout read. All idempotent shapes: the auth module creates the
-- session tables with CREATE TABLE IF NOT EXISTS too, so both land on the
-- same schema.

ALTER TABLE orders ADD COLUMN buyer_email TEXT;
ALTER TABLE orders ADD COLUMN tier TEXT;
ALTER TABLE orders ADD COLUMN currency TEXT;
ALTER TABLE orders ADD COLUMN amount INTEGER;
ALTER TABLE orders ADD COLUMN livemode INTEGER DEFAULT 0;
ALTER TABLE orders ADD COLUMN period TEXT;
ALTER TABLE orders ADD COLUMN subscription_ref TEXT;
ALTER TABLE orders ADD COLUMN updated_at_ms INTEGER;

CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS shipsite_sessions_token_hash ON shipsite_sessions (token_hash);

CREATE TABLE IF NOT EXISTS shipsite_auth_identities (
  sub TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  picture TEXT
);
