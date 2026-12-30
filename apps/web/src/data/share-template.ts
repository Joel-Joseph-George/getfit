import { normalizeTerm } from "@getfit/catalog";
import type { GritleafDB, WorkoutTemplate } from "./db.ts";
import { EQUIPMENT, LEVELS, type Level, type LibraryExercise } from "./exercises.ts";
import { createRepo, type RepoOptions } from "./repo.ts";
import {
  createTemplates,
  templateProblem,
  type TemplateExercise,
  type TemplateInput,
} from "./templates.ts";

/**
 * Sharing a workout template (#50). The whole template is in the link, after the "#",
 * which browsers never send to a server. So nothing is stored anywhere, the link works
 * for as long as someone has it, and it can't be used to see anything else.
 */

/** An exercise that the sender made: the friend gets a copy of it. */
export interface SharedOwnExercise {
  name: string;
  equipment: string[];
  level?: Level;
  primary: string[];
  secondary: string[];
}
export interface SharedExercise {
  /** An id from the library, the same for everyone; or an exercise of the sender's own. */
  exercise: string | SharedOwnExercise;
  sets: number;
  reps: number;
}
export interface SharedTemplate {
  name: string;
  exercises: SharedExercise[];
}

export const SHARED_PATH = "/gym/templates/shared";
const VERSION = 1;
/** Far more than any real template: twenty exercises take about 1,200. */
const MAX_CODE = 20_000;
const LIBRARY_ID = /^ex:[a-z0-9-]{1,100}$/;

function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function decode(code: string): unknown {
  const binary = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

/** The link for a valid template. Throws when it has an exercise that was deleted. */
export function templateLink(
  { name, exercises }: TemplateInput,
  own: readonly LibraryExercise[],
  origin = window.location.origin,
): string {
  const e = exercises.map(({ exercise_id, sets, reps }) => {
    if (LIBRARY_ID.test(exercise_id)) return [exercise_id, sets, reps];
    const mine = own.find((o) => o.id === exercise_id);
    if (!mine) throw new Error(`No exercise ${exercise_id}`);
    const { equipment: q, level: l, primaryMuscles: p, secondaryMuscles: s } = mine;
    return [{ n: mine.name, q, l, p, s }, sets, reps];
  });
  return `${origin}${SHARED_PATH}#t=${encode({ v: VERSION, n: name.trim(), e })}`;
}

/** The code in a link, or in a message with a link in it. */
export const codeIn = (text: string): string | undefined => /#t=([\w-]+)/.exec(text)?.[1];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isName = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 100;
const isMuscles = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= 20 &&
  v.every((m) => typeof m === "string" && /^[a-z0-9:-]{1,60}$/.test(m));

function readExercise(value: unknown): SharedExercise["exercise"] | undefined {
  if (typeof value === "string") return LIBRARY_ID.test(value) ? value : undefined;
  if (!isObject(value)) return undefined;
  const { n, q, l, p, s } = value;
  const equipment = EQUIPMENT.filter((e) => Array.isArray(q) && q.includes(e));
  const level = LEVELS.find((x) => x === l);
  if (!isName(n) || !isMuscles(p) || !isMuscles(s)) return undefined;
  return { name: n.trim(), equipment, ...(level ? { level } : {}), primary: p, secondary: s };
}

/** What a code holds; undefined when it's damaged or isn't one. Anyone can write a link. */
export function readTemplate(code: string): SharedTemplate | undefined {
  if (code.length > MAX_CODE) return undefined;
  let value: unknown;
  try {
    value = decode(code);
  } catch {
    return undefined;
  }
  if (!isObject(value) || value.v !== VERSION || !isName(value.n) || !Array.isArray(value.e))
    return undefined;
  const exercises: SharedExercise[] = [];
  for (const row of value.e as unknown[]) {
    if (!Array.isArray(row)) return undefined;
    const [what, sets, reps] = row as unknown[];
    const exercise = readExercise(what);
    if (!exercise || typeof sets !== "number" || typeof reps !== "number") return undefined;
    exercises.push({ exercise, sets, reps });
  }
  const name = value.n.trim();
  // The same rules as for a template made here. An own exercise has no id yet: its name will do.
  const ids = exercises.map(({ exercise, sets, reps }) => ({
    exercise_id: typeof exercise === "string" ? exercise : `own:${normalizeTerm(exercise.name)}`,
    sets,
    reps,
  }));
  return templateProblem({ name, exercises: ids }) ? undefined : { name, exercises };
}

/**
 * Adds a shared template. An exercise of the sender's own is added too, unless this person
 * has one with that name. All or nothing.
 */
export function addShared(
  db: GritleafDB,
  { name, exercises }: SharedTemplate,
  options: RepoOptions = {},
): Promise<WorkoutTemplate> {
  const own = createRepo(db, "custom_exercise", options);
  return db.transaction("rw", db.workout_template, db.custom_exercise, db.outbox, async () => {
    const mine = await own.list();
    const rows: TemplateExercise[] = [];
    for (const { exercise, sets, reps } of exercises) {
      if (typeof exercise === "string") {
        rows.push({ exercise_id: exercise, sets, reps });
        continue;
      }
      const same = mine.find((m) => normalizeTerm(m.name) === normalizeTerm(exercise.name));
      const row =
        same ??
        (await own.add({
          name: exercise.name,
          equipment: exercise.equipment,
          ...(exercise.level ? { level: exercise.level } : {}),
          primary_muscles: exercise.primary,
          secondary_muscles: exercise.secondary,
          instructions: [],
        }));
      rows.push({ exercise_id: row.id, sets, reps });
    }
    return createTemplates(db, options).save({ name, exercises: rows });
  });
}
