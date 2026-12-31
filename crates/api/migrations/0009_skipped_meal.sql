-- Meals skipped for one day (#102): that day's goal drops by their calories. Made like the
-- tables in 0002_user_data.sql, with the `version` that sync needs (0003_sync_version.sql).
CREATE TABLE skipped_meal (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  meal TEXT NOT NULL,
  -- The meal's goal when it was skipped, so editing the meals later leaves past days alone.
  kcal REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX skipped_meal_version ON skipped_meal (user_id, version);
