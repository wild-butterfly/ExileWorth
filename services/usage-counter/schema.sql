-- One row per running copy of ExileWorth, refreshed by each ping.
CREATE TABLE IF NOT EXISTS seen (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  game TEXT NOT NULL,
  version TEXT NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS seen_last ON seen (last_seen);

-- One row per copy per UTC day it was open.
CREATE TABLE IF NOT EXISTS daily (
  day TEXT NOT NULL,
  id TEXT NOT NULL,
  platform TEXT NOT NULL,
  PRIMARY KEY (day, id)
);
