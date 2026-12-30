-- Numbers from Apple Health (#44), one row a day. Made like the tables in
-- 0002_user_data.sql, but the server writes these: an iPhone shortcut sends them.
CREATE TABLE health_day (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- The date again, so a day that's sent twice is one row.
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  steps INTEGER,
  active_kcal REAL,
  exercise_min REAL,
  resting_hr REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX health_day_version ON health_day (user_id, version);

-- The key that a person's shortcut sends with. A new one replaces the old one.
CREATE TABLE health_key (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- Only a hash, so a copy of the database can't be used to send anything.
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  -- When it last sent something. The app shows this.
  received_at TEXT
) STRICT;
