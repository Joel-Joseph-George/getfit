-- One row per person. Sign-in (#35) adds who they are; every table of user data
-- (#36) points here, so deleting a user can delete everything they own.
CREATE TABLE user (
  id TEXT PRIMARY KEY NOT NULL,
  -- ISO 8601, UTC.
  created_at TEXT NOT NULL
) STRICT;
