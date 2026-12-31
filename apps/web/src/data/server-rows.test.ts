import { describe, expect, it } from "vitest";
import serverRows from "../../../../crates/core/fixtures/rows.json";
import { USER_TABLES, parseBackup } from "./backup.ts";
import type { BaseRow, UserTables } from "./db.ts";

/**
 * The server keeps the same rows as the app (#36). `Required` makes a new field a
 * type error here until it's added; the comparison then asks for it in the file that
 * the server's tests save and read back (crates/core/src/store.rs), which in turn
 * need a column for it. So a field can't be added on one side only.
 */
type FullRow<R> = Omit<Required<R>, "user_id">;
const macros = { kcal: 130.5, protein_g: 2.5, carbs_g: 28.25, fat_g: 0.5, fibre_g: 0.75 };
const base = (table: string): Omit<BaseRow, "user_id"> => ({
  id: `0198-${table}`,
  created_at: "2026-12-25T06:00:00.000Z",
  updated_at: "2026-12-25T06:05:00.000Z",
  deleted: false,
});

const rows: { [T in keyof UserTables]: FullRow<UserTables[T]> } = {
  profile: {
    ...base("profile"),
    sex: "female",
    birth_date: "1990-05-14",
    height_cm: 165.5,
    activity_level: "moderate",
    goal: "lose",
    target_weight_kg: 60.5,
    target_weight_on: "2026-12-20",
    units: "metric",
    macro_targets: macros,
    targets_custom: true,
    water_goal_ml: 2500.5,
    meal_slots: [{ name: "Breakfast", kcal: 450.5 }],
  },
  weight_entry: {
    ...base("weight_entry"),
    date: "2026-12-25",
    weight_kg: 73.4,
    note: "After a run",
  },
  measurement: { ...base("measurement"), date: "2026-12-25", kind: "waist", value: 80.5 },
  workout_template: {
    ...base("workout_template"),
    name: "Push day",
    exercises: [{ exercise_id: "ex:barbell-bench-press", sets: 3, reps: 8 }],
  },
  workout_session: {
    ...base("workout_session"),
    started_at: "2026-12-25T06:30:00.000Z",
    ended_at: "2026-12-25T07:15:00.000Z",
    template_id: "0198-template",
    notes: "Felt good",
    exercise_ids: ["ex:barbell-bench-press"],
  },
  workout_set: {
    ...base("workout_set"),
    session_id: "0198-session",
    exercise_id: "ex:barbell-bench-press",
    order: 0,
    weight_kg: 62.5,
    reps: 8,
    rpe: 8.5,
    is_warmup: false,
    rest_s: 90.5,
    set_type: "working",
  },
  food_log: {
    ...base("food_log"),
    date: "2026-12-25",
    meal: "Breakfast",
    food_id: "food:rice",
    name: "Rice",
    nutrition: macros,
    grams: 150.5,
    portion_name: "cup",
    portion_count: 1.5,
  },
  custom_food: {
    ...base("custom_food"),
    name: "My granola",
    per_100g: macros,
    portion: { label: "bowl", grams: 45.5 },
    per: "portion",
    barcode: "8901234567894",
  },
  custom_exercise: {
    ...base("custom_exercise"),
    name: "Bench dips",
    equipment: ["bodyweight"],
    level: "beginner",
    primary_muscles: ["triceps"],
    secondary_muscles: ["chest"],
    instructions: ["Lower slowly."],
  },
  custom_recipe: { ...base("custom_recipe"), name: "Sambar", servings: 4.5, cooked_g: 900.5 },
  recipe_ingredient: {
    ...base("recipe_ingredient"),
    recipe_id: "0198-recipe",
    food_id: "food:toor-dal",
    order: 1,
    grams: 100.5,
    portion_name: "cup",
    portion_count: 0.5,
    name: "Toor dal",
    per_100g: macros,
  },
  saved_meal: {
    ...base("saved_meal"),
    name: "Rice and dal",
    items: [
      {
        food_id: "food:rice",
        grams: 150.5,
        portion_name: "cup",
        portion_count: 1.5,
        name: "Rice",
        per_100g: macros,
      },
    ],
  },
  skipped_meal: {
    ...base("skipped_meal"),
    date: "2026-12-25",
    meal: "Evening snack",
    kcal: 200.5,
  },
  water_log: { ...base("water_log"), date: "2026-12-25", ml: 250.5 },
  exercise_note: {
    ...base("exercise_note"),
    exercise_id: "ex:barbell-bench-press",
    note: "Seat on 4",
  },
  health_day: {
    ...base("health_day"),
    id: "2026-12-25",
    date: "2026-12-25",
    steps: 8000,
    active_kcal: 400.5,
    exercise_min: 31.5,
    resting_hr: 61.5,
  },
};

describe("rows shared with the server", () => {
  it("are the same on both sides, with every field", () => {
    expect(serverRows).toEqual(rows);
    expect(Object.keys(rows).sort()).toEqual([...USER_TABLES].sort());
  });

  it("are rows the app accepts", () => {
    const tables = Object.fromEntries(Object.entries(rows).map(([t, row]) => [t, [row]]));
    const backup = { app: "gritleaf", format: 1, exported_at: "2026-12-25T07:00:00Z", tables };
    expect(() => parseBackup(JSON.stringify(backup))).not.toThrow();
  });
});
