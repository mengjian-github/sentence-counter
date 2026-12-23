-- Sentence Counter backend tables (backend-contract.md, "migrations").
-- auth_sessions and orders are created now so the contract's schema is on the
-- database before sign-in and payments are switched on; shipsite_contact_messages
-- is live from this migration because the contact page writes to it today.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  google_sub TEXT,
  email TEXT,
  expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  stripe_ref TEXT,
  plan TEXT,
  status TEXT
);

-- email and ip are carried alongside the contract's three columns: the contact
-- page promises a reply by email, and the 10/hour/IP rate limit is counted on ip.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  message TEXT,
  email TEXT,
  ip TEXT,
  created_at INTEGER
);

CREATE INDEX IF NOT EXISTS shipsite_contact_messages_ip_time
  ON shipsite_contact_messages (ip, created_at);
