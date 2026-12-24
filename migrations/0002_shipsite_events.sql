-- Additive only: the site's own event record (POST /api/_site/events).
-- No deletion trigger here: a retention cleanup is a separately authorized
-- owner action, never a side effect of an event insert.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at INTEGER NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name);
