import { Dexie, type EntityTable } from "dexie";

/**
 * On-device database (IndexedDB via Dexie). Every user table follows
 * docs/SCOPE.md §5: rows carry `id` (UUIDv7), `user_id`, `created_at`,
 * `updated_at` and `deleted` (soft delete, so sync can pass deletions on).
 * Every write also appends to `outbox` (see repo.ts) for sync in M4.
 */

/** Until login arrives (M4), rows belong to this placeholder user. */
export const LOCAL_USER_ID = "local";

export interface BaseRow {
  id: string;
  user_id: string;
  /** ISO 8601 timestamps. */
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export type MacroTargets = {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g?: number;
};

export interface Profile extends BaseRow {
  sex?: "male" | "female" | "other";
  birth_date?: string;
  height_cm?: number;
  activity_level?: string;
  goal?: string;
  target_weight_kg?: number | undefined;
  /** The day that goal was set: progress counts from there. */
  target_weight_on?: string | undefined;
  units?: "metric" | "imperial";
  macro_targets?: MacroTargets;
  /** True once the user has typed their own targets instead of the suggested ones. */
  targets_custom?: boolean;
  /** What they want to drink in a day (#102); none until they set one. */
  water_goal_ml?: number | undefined;
  /** Meal slots and their kcal goals (they add up to `macro_targets.kcal`). */
  meal_slots?: { name: string; kcal: number }[];
}

export interface WeightEntry extends BaseRow {
  /** Local date, YYYY-MM-DD. */
  date: string;
  weight_kg: number;
  note?: string;
}

export interface Measurement extends BaseRow {
  date: string;
  /** One of MEASURES in body.ts: waist, chest… or body_fat. */
  kind: string;
  /** Centimetres; percent for body_fat. */
  value: number;
}

export interface WorkoutTemplate extends BaseRow {
  name: string;
  exercises: { exercise_id: string; sets: number; reps: number }[];
}

export interface WorkoutSession extends BaseRow {
  started_at: string;
  ended_at?: string;
  template_id?: string;
  notes?: string;
  /** Exercises in the order they were added (#25), so an exercise shows before its first set. */
  exercise_ids?: string[];
}

/** v1 set types (docs/design/README.md): working, W warm-up, F failure, R rest-pause, A AMRAP. */
export type SetType = "working" | "W" | "F" | "R" | "A";

export interface WorkoutSet extends BaseRow {
  session_id: string;
  exercise_id: string;
  order: number;
  weight_kg: number;
  reps: number;
  rpe?: number;
  is_warmup: boolean;
  rest_s?: number;
  /** Missing on old rows: read as "W" when `is_warmup`, else "working". */
  set_type?: SetType;
}

export interface FoodLog extends BaseRow {
  date: string;
  meal: string;
  food_id: string;
  /** The food's name and the amount's nutrition when it was logged (#28). */
  name: string;
  nutrition: MacroTargets;
  grams: number;
  portion_name?: string;
  portion_count?: number;
}

/** A food with the user's own numbers (#29). */
export interface CustomFood extends BaseRow {
  name: string;
  per_100g: MacroTargets;
  portion?: { label: string; grams: number };
  /** Which way the numbers were typed, so editing shows them the same way. */
  per?: "100g" | "portion";
  /** Of a packaged food (#49), 13 digits (8 on small packs): scanning it again finds this food. */
  barcode?: string;
}

/** An exercise the user made (#24). Muscles and equipment use the catalog's ids. */
export interface CustomExercise extends BaseRow {
  name: string;
  equipment: string[];
  level?: "beginner" | "intermediate" | "expert";
  primary_muscles: string[];
  secondary_muscles: string[];
  instructions: string[];
}

export interface CustomRecipe extends BaseRow {
  name: string;
  servings: number;
  /** Weight of the finished dish; missing = the sum of its ingredients. */
  cooked_g?: number;
}

export interface RecipeIngredient extends BaseRow {
  recipe_id: string;
  /** A catalog food or a `custom_food`. */
  food_id: string;
  order: number;
  grams: number;
  portion_name?: string;
  portion_count?: number;
  /** The food's name and values when it was added, so a recipe never depends on the catalog. */
  name: string;
  per_100g: MacroTargets;
}

/** Foods eaten together (#102), like chapati and a curry: on the plate in one tap. */
export interface SavedMeal extends BaseRow {
  name: string;
  items: {
    food_id: string;
    grams: number;
    portion_name?: string;
    portion_count?: number;
    /** The food's name and values when the meal was saved, as in a recipe. */
    name: string;
    per_100g: MacroTargets;
  }[];
}

/** A meal skipped for one day (#102): that day's goal drops by its calories. */
export interface SkippedMeal extends BaseRow {
  date: string;
  meal: string;
  /** The meal's goal when it was skipped. */
  kcal: number;
}

/** One drink of water (#102); a day's water is the sum of its drinks. */
export interface WaterLog extends BaseRow {
  date: string;
  ml: number;
}

/** What to remember about an exercise (#102), like "seat on 4". */
export interface ExerciseNote extends BaseRow {
  /** A catalog exercise or a `custom_exercise`. */
  exercise_id: string;
  note: string;
}

/** A day's numbers from Apple Health (#44). The server writes these; its id is the date. */
export interface HealthDay extends BaseRow {
  date: string;
  steps?: number;
  /** Energy from moving, without what the body uses at rest. */
  active_kcal?: number;
  exercise_min?: number;
  resting_hr?: number;
}

/** Row types by table name. */
export interface UserTables {
  profile: Profile;
  weight_entry: WeightEntry;
  measurement: Measurement;
  workout_template: WorkoutTemplate;
  workout_session: WorkoutSession;
  workout_set: WorkoutSet;
  food_log: FoodLog;
  custom_food: CustomFood;
  custom_recipe: CustomRecipe;
  custom_exercise: CustomExercise;
  recipe_ingredient: RecipeIngredient;
  saved_meal: SavedMeal;
  skipped_meal: SkippedMeal;
  water_log: WaterLog;
  exercise_note: ExerciseNote;
  health_day: HealthDay;
}
export type UserTableName = keyof UserTables;

export interface OutboxEntry {
  /** UUIDv7: sorting by id = write order. */
  id: string;
  op: "insert" | "update" | "delete";
  table: UserTableName;
  row_id: string;
  /** The whole row after the change. */
  row: BaseRow;
  at: string;
}

/** One verified catalog chunk, kept so search works offline. */
export interface StoredChunk {
  name: string;
  version: number;
  checksum: string;
  lazy: boolean;
  body: string;
}

/** In `meta`: how far this device has read the server's changes (#39). */
export const SYNC_CURSOR_KEY = "sync-cursor";

/** In `meta`: whose account this device's data belongs to, once it has synced. */
export const SYNC_OWNER_KEY = "sync-owner";

export interface MetaRow {
  key: string;
  value: unknown;
}

// Dexie index strings: the first entry is the primary key, the rest are indexes.
const BASE = "id, user_id, updated_at";

export type GritleafDB = Dexie & {
  [T in UserTableName]: EntityTable<UserTables[T], "id">;
} & {
  outbox: EntityTable<OutboxEntry, "id">;
  catalog_chunks: EntityTable<StoredChunk, "name">;
  meta: EntityTable<MetaRow, "key">;
};

export function openDb(name = "gritleaf"): GritleafDB {
  const db = new Dexie(name) as GritleafDB;
  db.version(1).stores({
    profile: BASE,
    weight_entry: `${BASE}, date`,
    measurement: `${BASE}, date`,
    workout_template: BASE,
    workout_session: `${BASE}, started_at`,
    workout_set: `${BASE}, session_id`,
    food_log: `${BASE}, date`,
    custom_food: BASE,
    custom_recipe: BASE,
    recipe_ingredient: `${BASE}, recipe_id`,
    outbox: "id",
    catalog_chunks: "name",
    meta: "key",
  });
  // v2 (#24): custom exercises. Dexie keeps the v1 tables and adds this one.
  db.version(2).stores({ custom_exercise: BASE });
  // v3 (#102): saved meals.
  db.version(3).stores({ saved_meal: BASE });
  // v4 (#44): Apple Health.
  db.version(4).stores({ health_day: `${BASE}, date` });
  // v5 (#102): skipped meals.
  db.version(5).stores({ skipped_meal: `${BASE}, date` });
  // v6 (#102): water.
  db.version(6).stores({ water_log: `${BASE}, date` });
  // v7 (#102): notes on exercises.
  db.version(7).stores({ exercise_note: BASE });
  return db;
}

let shared: GritleafDB | undefined;

/** The app's database, opened on first use. */
export function getDb(): GritleafDB {
  shared ??= openDb();
  return shared;
}
