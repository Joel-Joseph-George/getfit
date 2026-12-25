-- Everything a person logs, one table for each kind (docs/SCOPE.md §5). The columns
-- match the app's own tables (apps/web/src/data/db.ts) and crates/core/src/store.rs;
-- tests on both sides fail when they don't.
--
-- * The key is (user_id, id), never id alone: ids are made on the device, so one
--   person's row must not be able to clash with, or overwrite, someone else's.
-- * Deleting a user deletes all their rows (ON DELETE CASCADE).
-- * `deleted` marks a soft delete, so that a deletion reaches the other devices.
-- * No links between these tables: a set may arrive before its workout.
-- * Lists and small objects are JSON text. true/false is 1/0. Dates are ISO 8601.

CREATE TABLE profile (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  sex TEXT,
  birth_date TEXT,
  height_cm REAL,
  activity_level TEXT,
  goal TEXT,
  target_weight_kg REAL,
  units TEXT,
  macro_targets TEXT CHECK (json_valid(macro_targets)),
  targets_custom INTEGER CHECK (targets_custom IN (0, 1)),
  meal_slots TEXT CHECK (json_valid(meal_slots)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE weight_entry (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE measurement (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  value REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE workout_template (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  exercises TEXT NOT NULL CHECK (json_valid(exercises)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE workout_session (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  template_id TEXT,
  notes TEXT,
  exercise_ids TEXT CHECK (json_valid(exercise_ids)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE workout_set (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  "order" INTEGER NOT NULL,
  weight_kg REAL NOT NULL,
  reps INTEGER NOT NULL,
  rpe REAL,
  is_warmup INTEGER NOT NULL CHECK (is_warmup IN (0, 1)),
  rest_s REAL,
  set_type TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE food_log (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  meal TEXT NOT NULL,
  food_id TEXT NOT NULL,
  name TEXT NOT NULL,
  nutrition TEXT NOT NULL CHECK (json_valid(nutrition)),
  grams REAL NOT NULL,
  portion_name TEXT,
  portion_count REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE custom_food (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  per_100g TEXT NOT NULL CHECK (json_valid(per_100g)),
  portion TEXT CHECK (json_valid(portion)),
  per TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE custom_exercise (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  equipment TEXT NOT NULL CHECK (json_valid(equipment)),
  level TEXT,
  primary_muscles TEXT NOT NULL CHECK (json_valid(primary_muscles)),
  secondary_muscles TEXT NOT NULL CHECK (json_valid(secondary_muscles)),
  instructions TEXT NOT NULL CHECK (json_valid(instructions)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE custom_recipe (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  servings REAL NOT NULL,
  cooked_g REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE recipe_ingredient (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  food_id TEXT NOT NULL,
  "order" INTEGER NOT NULL,
  grams REAL NOT NULL,
  portion_name TEXT,
  portion_count REAL,
  name TEXT NOT NULL,
  per_100g TEXT NOT NULL CHECK (json_valid(per_100g)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
