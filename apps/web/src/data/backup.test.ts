import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  countRows,
  createBackup,
  csvFile,
  deleteUserData,
  jsonFile,
  parseBackup,
  restoreBackup,
  USER_TABLES,
} from "./backup.ts";
import { openDb, type GritleafDB, type UserTableName, type UserTables } from "./db.ts";
import { createRepo, outboxEntries } from "./repo.ts";

const macros = { kcal: 100, protein_g: 5, carbs_g: 10, fat_g: 2, fibre_g: 1 };
type Fields<T extends UserTableName> = Omit<
  UserTables[T],
  "id" | "user_id" | "created_at" | "updated_at" | "deleted"
>;
/** One full row for every table, so a field the checks get wrong shows up here. */
const SAMPLES: { [T in UserTableName]: Fields<T> } = {
  profile: {
    sex: "male",
    birth_date: "1996-05-04",
    height_cm: 175,
    activity_level: "light",
    goal: "maintain",
    target_weight_kg: 70,
    units: "metric",
    macro_targets: macros,
    targets_custom: false,
    water_goal_ml: 2500,
    meal_slots: [{ name: "Lunch", kcal: 700 }],
  },
  weight_entry: { date: "2026-12-25", weight_kg: 77.1, note: "after a run" },
  measurement: { date: "2026-12-25", kind: "waist", value: 82 },
  workout_template: { name: "Push", exercises: [{ exercise_id: "ex:a", sets: 3, reps: 8 }] },
  workout_session: {
    started_at: "2026-12-25T09:00:00.000Z",
    ended_at: "2026-12-25T10:00:00.000Z",
    template_id: "t",
    notes: "good",
    exercise_ids: ["ex:a"],
  },
  workout_set: {
    session_id: "s",
    exercise_id: "ex:a",
    order: 0,
    weight_kg: 60,
    reps: 8,
    rpe: 8.5,
    is_warmup: false,
    rest_s: 90,
    set_type: "working",
  },
  food_log: {
    date: "2026-12-25",
    meal: "Lunch",
    food_id: "food:rice",
    name: "ചോറ്",
    nutrition: macros,
    grams: 150,
    portion_name: "cup",
    portion_count: 1,
  },
  custom_food: {
    name: "Bar",
    per_100g: macros,
    portion: { label: "bar", grams: 40 },
    per: "portion",
    barcode: "8901234567894",
  },
  custom_recipe: { name: "Curry", servings: 4, cooked_g: 900 },
  saved_meal: {
    name: "Rice and bar",
    items: [{ food_id: "food:rice", grams: 150, name: "Rice", per_100g: macros }],
  },
  skipped_meal: { date: "2026-12-25", meal: "Lunch", kcal: 600 },
  water_log: { date: "2026-12-25", ml: 250 },
  exercise_note: { exercise_id: "ex:row", note: "Seat on 4" },
  health_day: { date: "2026-12-25", steps: 8000, active_kcal: 400, resting_hr: 61 },
  custom_exercise: {
    name: "Band pull",
    equipment: ["band"],
    level: "beginner",
    primary_muscles: ["muscle:lats"],
    secondary_muscles: [],
    instructions: ["Pull."],
  },
  recipe_ingredient: {
    recipe_id: "r",
    food_id: "food:rice",
    order: 0,
    grams: 200,
    portion_name: "cup",
    portion_count: 2,
    name: "Rice",
    per_100g: macros,
  },
};

let db: GritleafDB;
let other: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`backup-test-${n++}`);
  other = openDb(`backup-test-${n++}`);
});
afterEach(async () => {
  await Promise.all([db.delete(), other.delete()]);
});

const fill = async (target: GritleafDB) => {
  for (const name of USER_TABLES) await createRepo(target, name).add(SAMPLES[name] as never);
};
const toFile = async (from: GritleafDB) => jsonFile(await createBackup(from)).text();

describe("backup", () => {
  it("covers every user table in the database", () => {
    const appTables = ["outbox", "catalog_chunks", "meta"];
    expect([...USER_TABLES, ...appTables].sort()).toEqual(db.tables.map((t) => t.name).sort());
  });

  it("round-trips: export, delete everything, restore, export again", async () => {
    await fill(db);
    const before = await createBackup(db);
    expect(countRows(before)).toBe(USER_TABLES.length);
    const file = await toFile(db);
    await deleteUserData(db);
    expect(countRows(await createBackup(db))).toBe(0);

    expect(await restoreBackup(db, parseBackup(file))).toBe(USER_TABLES.length);
    expect((await createBackup(db)).tables).toEqual(before.tables);
    // Restored rows are queued for sync like any other.
    expect(await outboxEntries(db)).toHaveLength(USER_TABLES.length);
    // A second time changes nothing.
    expect(await restoreBackup(db, parseBackup(file))).toBe(0);
    expect(await outboxEntries(db)).toHaveLength(USER_TABLES.length);
  });

  it("leaves deleted rows out, except own exercises that logged sets name", async () => {
    const exercises = createRepo(db, "custom_exercise");
    const used = await exercises.add(SAMPLES.custom_exercise);
    const unused = await exercises.add(SAMPLES.custom_exercise);
    await createRepo(db, "workout_set").add({ ...SAMPLES.workout_set, exercise_id: used.id });
    const weight = await createRepo(db, "weight_entry").add(SAMPLES.weight_entry);
    await createRepo(db, "weight_entry").remove(weight.id);
    await exercises.remove(used.id);
    await exercises.remove(unused.id);
    const { tables } = await createBackup(db);
    expect(tables.weight_entry).toEqual([]);
    expect(tables.custom_exercise?.map((r) => r.id)).toEqual([used.id]);
  });

  it("keeps whichever copy changed last", async () => {
    const at = (d: number) => ({ now: () => new Date(2026, 11, d) });
    const row = await createRepo(db, "weight_entry", at(1)).add(SAMPLES.weight_entry);
    const early = parseBackup(await toFile(db));
    await createRepo(db, "weight_entry", at(2)).update(row.id, { weight_kg: 80 });
    const late = parseBackup(await toFile(db));

    expect(await restoreBackup(db, early)).toBe(0);
    expect((await db.weight_entry.get(row.id))?.weight_kg).toBe(80);
    await restoreBackup(other, early);
    expect(await restoreBackup(other, late)).toBe(1);
    expect((await other.weight_entry.get(row.id))?.weight_kg).toBe(80);
  });

  it("replaces the profile made on a new phone", async () => {
    await createRepo(db, "profile").add(SAMPLES.profile);
    await createRepo(other, "profile").add({ ...SAMPLES.profile, height_cm: 160 });
    await restoreBackup(other, parseBackup(await toFile(db)));
    expect((await createRepo(other, "profile").list()).map((p) => p.height_cm)).toEqual([175]);
  });

  it("restores all or nothing when the device storage fails", async () => {
    await fill(db);
    const file = await toFile(db);
    other.workout_set.hook("creating", () => {
      throw new Error("QuotaExceededError");
    });
    await expect(restoreBackup(other, parseBackup(file))).rejects.toThrow();
    expect(countRows(await createBackup(other))).toBe(0);
    expect(await outboxEntries(other)).toEqual([]);
  });
});

describe("parseBackup", () => {
  const good = {
    app: "gritleaf",
    format: 1,
    exported_at: "2026-12-25T00:00:00.000Z",
    tables: {
      weight_entry: [
        {
          id: "a",
          user_id: "local",
          created_at: "2026-12-25T00:00:00.000Z",
          updated_at: "2026-12-25T00:00:00.000Z",
          deleted: false,
          date: "2026-12-25",
          weight_kg: 77,
        },
      ],
    },
  };
  const row = good.tables.weight_entry[0]!;
  it("accepts a good file", () => {
    expect(countRows(parseBackup(JSON.stringify(good)))).toBe(1);
  });
  it.each([
    ["not JSON", "hello", "isn't a Gritleaf backup"],
    ["null", "null", "isn't a Gritleaf backup"],
    ["another app's file", '{"tables":{}}', "isn't a Gritleaf backup"],
    ["a later format", { ...good, format: 2 }, "another version"],
    ["an unknown table", { ...good, tables: { outbox: [] } }, "damaged"],
    ["an inherited name", { ...good, tables: { constructor: [] } }, "damaged"],
    ["a table that isn't a list", { ...good, tables: { weight_entry: {} } }, "damaged"],
    ["an empty row", { ...good, tables: { weight_entry: [null] } }, "damaged"],
    ["a row without an id", { ...good, tables: { weight_entry: [{ ...row, id: 1 }] } }, "damaged"],
    [
      "text for a number",
      { ...good, tables: { weight_entry: [{ ...row, weight_kg: "77" }] } },
      "damaged",
    ],
    [
      "an impossible date",
      { ...good, tables: { weight_entry: [{ ...row, date: "2026-13-45" }] } },
      "damaged",
    ],
  ])("refuses %s", (_name, file, message) => {
    expect(() => parseBackup(typeof file === "string" ? file : JSON.stringify(file))).toThrow(
      message,
    );
  });
});

it("puts each kind of data that has any in its own CSV", async () => {
  await createRepo(db, "weight_entry").add(SAMPLES.weight_entry);
  await createRepo(db, "food_log").add(SAMPLES.food_log);
  const text = await csvFile(await createBackup(db)).text();
  expect(text).toContain("weight_entry.csv");
  expect(text).toContain("date,weight_kg,note,id,created_at,updated_at\r\n");
  expect(text).toContain("nutrition.kcal");
  expect(text).toContain("ചോറ്");
  expect(text).not.toContain("measurement.csv");
  expect(text).not.toContain("user_id");
});

it("deletes every user table and the outbox, and keeps the library", async () => {
  await fill(db);
  await db.meta.put({ key: "catalog-manifest", value: 1 });
  await deleteUserData(db);
  for (const name of USER_TABLES) expect(await db.table(name).count()).toBe(0);
  expect(await db.outbox.count()).toBe(0);
  expect(await db.meta.count()).toBe(1);
});
