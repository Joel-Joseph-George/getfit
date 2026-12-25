-- What sync needs (#38). `user.version` counts a person's changes; each saved row
-- takes the next number. A device remembers the highest number it has seen and asks
-- for everything after it, so nothing depends on any device's clock being right.
ALTER TABLE user ADD COLUMN version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE profile ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX profile_version ON profile (user_id, version);

ALTER TABLE weight_entry ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX weight_entry_version ON weight_entry (user_id, version);

ALTER TABLE measurement ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX measurement_version ON measurement (user_id, version);

ALTER TABLE workout_template ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX workout_template_version ON workout_template (user_id, version);

ALTER TABLE workout_session ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX workout_session_version ON workout_session (user_id, version);

ALTER TABLE workout_set ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX workout_set_version ON workout_set (user_id, version);

ALTER TABLE food_log ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX food_log_version ON food_log (user_id, version);

ALTER TABLE custom_food ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX custom_food_version ON custom_food (user_id, version);

ALTER TABLE custom_exercise ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX custom_exercise_version ON custom_exercise (user_id, version);

ALTER TABLE custom_recipe ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX custom_recipe_version ON custom_recipe (user_id, version);

ALTER TABLE recipe_ingredient ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX recipe_ingredient_version ON recipe_ingredient (user_id, version);
