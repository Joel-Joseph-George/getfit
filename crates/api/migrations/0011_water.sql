-- Water (#102): one row for each drink, and the goal for a day. Made like the tables in
-- 0002_user_data.sql, with the `version` that sync needs (0003_sync_version.sql).
CREATE TABLE water_log (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  ml REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX water_log_version ON water_log (user_id, version);

ALTER TABLE profile ADD COLUMN water_goal_ml REAL;
