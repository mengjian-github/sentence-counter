-- Shared Stripe event dedupe table for /api/pay/webhook and /api/pay/relay.
-- Same shape lib/shipsite-relay.mjs creates with CREATE TABLE IF NOT EXISTS,
-- so both delivery paths claim against one table.
CREATE TABLE IF NOT EXISTS shipsite_relay_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at_ms INTEGER NOT NULL
);
