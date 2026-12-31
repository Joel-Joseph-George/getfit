-- Notes that stay with an exercise (#102), like the height of a seat. Made like the tables in
-- 0002_user_data.sql, with the `version` that sync needs (0003_sync_version.sql).
CREATE TABLE exercise_note (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX exercise_note_version ON exercise_note (user_id, version);
