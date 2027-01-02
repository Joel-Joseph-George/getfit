-- Notes about the app, sent from You → Send feedback (#164).
CREATE TABLE feedback (
  -- Made by the app, so a note sent twice is saved once.
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- Unix seconds.
  created_at INTEGER NOT NULL,
  text TEXT NOT NULL,
  -- The kind of page they were on, like /gym/workouts/$sessionId, if it's known.
  page TEXT,
  version TEXT NOT NULL
) STRICT;

CREATE INDEX feedback_user ON feedback (user_id, created_at);
