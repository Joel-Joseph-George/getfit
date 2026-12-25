-- Sign-in with Google (#35).

-- `google_sub` is Google's own id for the account. It never changes, unlike the
-- email, so it is what finds a person again.
ALTER TABLE user ADD COLUMN google_sub TEXT;
ALTER TABLE user ADD COLUMN email TEXT;
ALTER TABLE user ADD COLUMN name TEXT;
CREATE UNIQUE INDEX user_google_sub ON user (google_sub);

-- One row for each signed-in browser. Only hashes of its refresh tokens are kept,
-- so a copy of this table can't be used to sign in. Times are Unix seconds.
CREATE TABLE auth_session (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  -- The token before this one: still taken once more, in case the answer with
  -- the new token never arrived.
  previous_hash TEXT,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX auth_session_user ON auth_session (user_id);
CREATE INDEX auth_session_expires ON auth_session (expires_at);
