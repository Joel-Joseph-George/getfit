import { toCsv } from "../lib/csv.ts";
import { isIsoDate } from "../lib/dates.ts";
import { zip } from "../lib/zip.ts";
import {
  LOCAL_USER_ID,
  SYNC_CURSOR_KEY,
  SYNC_OWNER_KEY,
  type BaseRow,
  type GritleafDB,
  type OutboxEntry,
  type UserTableName,
} from "./db.ts";
import { uuidv7 } from "./uuid.ts";

/**
 * The user's data as files, back in again, and off the device (#33). The JSON
 * file holds everything and can be restored; the CSV files are for spreadsheets.
 */

export const BACKUP_FORMAT = 1;

export interface Backup {
  app: "gritleaf";
  format: number;
  exported_at: string;
  tables: Partial<Record<UserTableName, BaseRow[]>>;
}

// ---------------------------------------------------------------------------
// What a row must look like. A backup is a file from outside, so nothing in it
// is trusted: one wrong value could break a screen every time it opens.
// ---------------------------------------------------------------------------

type Check = (value: unknown) => boolean;
const text: Check = (v) => typeof v === "string";
const number: Check = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const bool: Check = (v) => typeof v === "boolean";
const time: Check = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const day: Check = (v) => isIsoDate(v);
const oneOf =
  (...values: string[]): Check =>
  (v) =>
    typeof v === "string" && values.includes(v);
const maybe =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const listOf =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === "object" &&
    v !== null &&
    Object.entries(fields).every(([key, check]) => check((v as Record<string, unknown>)[key]));

const macros = shape({
  kcal: number,
  protein_g: number,
  carbs_g: number,
  fat_g: number,
  fibre_g: maybe(number),
});
const level = oneOf("beginner", "intermediate", "expert");
const base = shape({ id: text, created_at: time, updated_at: time, deleted: bool });

/** Every user table. A new one doesn't compile until it's listed, so none is left out. */
const TABLES: Record<UserTableName, Check> = {
  profile: shape({
    sex: maybe(oneOf("male", "female", "other")),
    birth_date: maybe(day),
    height_cm: maybe(number),
    activity_level: maybe(text),
    goal: maybe(text),
    target_weight_kg: maybe(number),
    target_weight_on: maybe(day),
    units: maybe(oneOf("metric", "imperial")),
    macro_targets: maybe(macros),
    targets_custom: maybe(bool),
    water_goal_ml: maybe(number),
    meal_slots: maybe(listOf(shape({ name: text, kcal: number }))),
  }),
  weight_entry: shape({ date: day, weight_kg: number, note: maybe(text) }),
  measurement: shape({ date: day, kind: text, value: number }),
  workout_template: shape({
    name: text,
    exercises: listOf(shape({ exercise_id: text, sets: number, reps: number })),
  }),
  workout_session: shape({
    started_at: time,
    ended_at: maybe(time),
    template_id: maybe(text),
    notes: maybe(text),
    exercise_ids: maybe(listOf(text)),
  }),
  workout_set: shape({
    session_id: text,
    exercise_id: text,
    order: number,
    weight_kg: number,
    reps: number,
    rpe: maybe(number),
    is_warmup: bool,
    rest_s: maybe(number),
    set_type: maybe(oneOf("working", "W", "F", "R", "A")),
  }),
  food_log: shape({
    date: day,
    meal: text,
    food_id: text,
    name: text,
    nutrition: macros,
    grams: number,
    portion_name: maybe(text),
    portion_count: maybe(number),
  }),
  custom_food: shape({
    name: text,
    per_100g: macros,
    portion: maybe(shape({ label: text, grams: number })),
    per: maybe(oneOf("100g", "portion")),
    barcode: maybe(text),
  }),
  custom_recipe: shape({ name: text, servings: number, cooked_g: maybe(number) }),
  custom_exercise: shape({
    name: text,
    equipment: listOf(text),
    level: maybe(level),
    primary_muscles: listOf(text),
    secondary_muscles: listOf(text),
    instructions: listOf(text),
  }),
  recipe_ingredient: shape({
    recipe_id: text,
    food_id: text,
    order: number,
    grams: number,
    portion_name: maybe(text),
    portion_count: maybe(number),
    name: text,
    per_100g: macros,
  }),
  saved_meal: shape({
    name: text,
    items: listOf(
      shape({
        food_id: text,
        grams: number,
        portion_name: maybe(text),
        portion_count: maybe(number),
        name: text,
        per_100g: macros,
      }),
    ),
  }),
  skipped_meal: shape({ date: day, meal: text, kcal: number }),
  water_log: shape({ date: day, ml: number }),
  exercise_note: shape({ exercise_id: text, note: text }),
  health_day: shape({
    date: day,
    steps: maybe(number),
    active_kcal: maybe(number),
    exercise_min: maybe(number),
    resting_hr: maybe(number),
  }),
};
export const USER_TABLES = Object.keys(TABLES) as UserTableName[];

const userTables = (db: GritleafDB) => USER_TABLES.map((name) => db.table<BaseRow, string>(name));

// ---------------------------------------------------------------------------
// Out
// ---------------------------------------------------------------------------

/**
 * Everything the user has logged, read in one go so the file is consistent.
 * Deleted rows stay out, except own exercises that logged sets still name.
 */
export async function createBackup(db: GritleafDB, now = new Date()): Promise<Backup> {
  const rows = await db.transaction("r", userTables(db), () =>
    Promise.all(userTables(db).map((t) => t.toArray())),
  );
  const all = Object.fromEntries(USER_TABLES.map((name, i) => [name, rows[i]!])) as Record<
    UserTableName,
    BaseRow[]
  >;
  const used = new Set(
    all.workout_set
      .filter((r) => !r.deleted)
      .map((r) => (r as { exercise_id?: string }).exercise_id),
  );
  return {
    app: "gritleaf",
    format: BACKUP_FORMAT,
    exported_at: now.toISOString(),
    tables: Object.fromEntries(
      USER_TABLES.map((name) => [
        name,
        all[name].filter((r) => !r.deleted || (name === "custom_exercise" && used.has(r.id))),
      ]),
    ),
  };
}

export const countRows = (backup: Backup): number =>
  Object.values(backup.tables).reduce((n, rows) => n + rows.length, 0);

/** The whole backup as one file. */
export const jsonFile = (backup: Backup): Blob =>
  new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });

/** One CSV per kind of data that has any, zipped. */
export function csvFile(backup: Backup): Blob {
  const files = Object.fromEntries(
    Object.entries(backup.tables)
      .filter(([, rows]) => rows.length > 0)
      // The two columns that say nothing here: one user, and no deleted rows.
      .map(([name, rows]) => [
        `${name}.csv`,
        toCsv(rows.map((r) => ({ ...r, user_id: undefined, deleted: undefined })).map(dropEmpty)),
      ]),
  );
  return zip(files, new Date(backup.exported_at));
}
const dropEmpty = (row: object) =>
  Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));

// ---------------------------------------------------------------------------
// Back in
// ---------------------------------------------------------------------------

/** Why a file can't be restored, in words for the user. */
export class BackupError extends Error {}

/** Reads a backup file. All or nothing: one bad row refuses the file. */
export function parseBackup(json: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupError("That file isn't a Gritleaf backup. Choose the JSON file you exported.");
  }
  const file = raw as Partial<Backup> | null;
  if (file?.app !== "gritleaf" || typeof file.tables !== "object" || file.tables === null)
    throw new BackupError("That file isn't a Gritleaf backup. Choose the JSON file you exported.");
  if (file.format !== BACKUP_FORMAT)
    throw new BackupError("That backup is from another version of the app. Update and try again.");
  const tables: Backup["tables"] = {};
  for (const [name, rows] of Object.entries(file.tables)) {
    // hasOwn: "constructor" isn't a table.
    const check = Object.hasOwn(TABLES, name) ? TABLES[name as UserTableName] : undefined;
    if (!check || !Array.isArray(rows) || !rows.every((r) => base(r) && check(r)))
      throw new BackupError("That backup is damaged, so nothing was restored.");
    tables[name as UserTableName] = rows;
  }
  return { app: "gritleaf", format: BACKUP_FORMAT, exported_at: String(file.exported_at), tables };
}

/**
 * Adds a backup's rows to this device and queues them for sync, in one
 * transaction. Where both have a row, the one changed last stays. There's one
 * profile, so the backup's replaces another. Returns how many rows changed.
 */
export function restoreBackup(
  db: GritleafDB,
  backup: Backup,
  { userId = LOCAL_USER_ID, now = () => new Date() } = {},
): Promise<number> {
  return db.transaction("rw", [...userTables(db), db.outbox], async () => {
    let changed = 0;
    const write = async (table: UserTableName, op: OutboxEntry["op"], rows: BaseRow[]) => {
      const at = now().toISOString();
      await db.table<BaseRow, string>(table).bulkPut(rows);
      await db.outbox.bulkAdd(
        rows.map((row) => ({ id: uuidv7(), op, table, row_id: row.id, row, at })),
      );
      changed += rows.length;
    };
    for (const name of USER_TABLES) {
      const incoming = (backup.tables[name] ?? []).map((r) => ({ ...r, user_id: userId }));
      const existing = await db.table<BaseRow, string>(name).bulkGet(incoming.map((r) => r.id));
      const newer = (i: number) =>
        Date.parse(incoming[i]!.updated_at) > Date.parse(existing[i]!.updated_at);
      await write(
        name,
        "insert",
        incoming.filter((_, i) => !existing[i]),
      );
      await write(
        name,
        "update",
        incoming.filter((_, i) => existing[i] && newer(i)),
      );
      if (name === "profile" && incoming.length > 0) {
        const ids = new Set(incoming.map((r) => r.id));
        const others = await db.profile.filter((p) => !p.deleted && !ids.has(p.id)).toArray();
        await write(
          name,
          "delete",
          others.map((p) => ({ ...p, deleted: true, updated_at: now().toISOString() })),
        );
      }
    }
    return changed;
  });
}

/**
 * After the account was deleted: this device's data belongs to no account any more. All
 * of it waits to be sent again, so it joins the next account that signs in here.
 */
export function leaveAccount(db: GritleafDB, now = () => new Date()): Promise<void> {
  return db.transaction("rw", [...userTables(db), db.outbox, db.meta], async () => {
    await db.meta.bulkDelete([SYNC_CURSOR_KEY, SYNC_OWNER_KEY]);
    await db.outbox.clear();
    const at = now().toISOString();
    for (const table of USER_TABLES) {
      const rows = await db
        .table<BaseRow, string>(table)
        .filter((r) => !r.deleted)
        .toArray();
      await db.outbox.bulkAdd(
        rows.map((row) => ({ id: uuidv7(), op: "insert", table, row_id: row.id, row, at })),
      );
    }
  });
}

// ---------------------------------------------------------------------------
// Off the device
// ---------------------------------------------------------------------------

/**
 * Removes everything the user has logged, for good, with the changes waiting to
 * sync. The food and exercise library isn't personal, so it stays and the app
 * still works offline. For sync, this is a new device again.
 */
export function deleteUserData(db: GritleafDB): Promise<void> {
  return db.transaction("rw", [...userTables(db), db.outbox, db.meta], async () => {
    await Promise.all([
      ...userTables(db).map((t) => t.clear()),
      db.outbox.clear(),
      db.meta.bulkDelete([SYNC_CURSOR_KEY, SYNC_OWNER_KEY]),
    ]);
  });
}
