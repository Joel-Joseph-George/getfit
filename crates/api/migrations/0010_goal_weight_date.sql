-- The day the goal weight was set (#102): progress towards it counts from there.
ALTER TABLE profile ADD COLUMN target_weight_on TEXT;
