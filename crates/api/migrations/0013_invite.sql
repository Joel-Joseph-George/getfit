-- Invite links (#43). The people who run Gritleaf are in the ALLOWED_EMAILS setting and
-- can make a link; whoever signs in with it is let in.

-- Set when someone joined with a link. Empty again when they're removed.
ALTER TABLE user ADD COLUMN invited_at TEXT;

-- One link for each person who can invite: a new one replaces the old one.
CREATE TABLE invite (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- Only a hash, so a copy of the database can't be used to get in.
  code_hash TEXT NOT NULL UNIQUE,
  -- Unix seconds.
  expires_at INTEGER NOT NULL,
  places_left INTEGER NOT NULL CHECK (places_left >= 0)
) STRICT;
