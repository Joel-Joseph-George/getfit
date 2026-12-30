-- Foods eaten together (#102), like chapati and a curry. Made like the tables in
-- 0002_user_data.sql, with the `version` that sync needs (0003_sync_version.sql).
CREATE TABLE saved_meal (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  items TEXT NOT NULL CHECK (json_valid(items)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX saved_meal_version ON saved_meal (user_id, version);
