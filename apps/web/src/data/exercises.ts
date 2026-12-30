import {
  Equipment as EquipmentEnum,
  normalizeTerm,
  type Catalog,
  type CatalogSearch,
  type Exercise,
  type Muscle,
} from "@getfit/catalog";
import { COMMON_EXERCISES } from "./common-exercises.ts";
import type { CustomExercise } from "./db.ts";

/**
 * The exercise library (#24): catalog exercises plus the user's own, in one
 * shape the screens can list, filter and show.
 */

export type MuscleGroup = Muscle["group"];
export type Equipment = Exercise["equipment"][number];
export type Level = Exercise["level"];

export const MUSCLE_GROUPS: readonly MuscleGroup[] = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "core",
  "legs",
  "neck",
];
export const EQUIPMENT: readonly Equipment[] = EquipmentEnum.options;
export const LEVELS: readonly Level[] = ["beginner", "intermediate", "expert"];

/** "ez-bar" → "EZ bar", "smith-machine" → "Smith machine". */
export function label(value: string): string {
  if (value === "ez-bar") return "EZ bar";
  const words = value.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export interface LibraryExercise {
  id: string;
  name: string;
  equipment: string[];
  level?: Level;
  mechanic?: "compound" | "isolation";
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  /** Absolute image URLs. */
  images: string[];
  custom: boolean;
}

/** The base is a full URL, or a folder of this site. */
const photoUrl = (path: string, base: string) =>
  new URL(path, new URL(base, window.location.origin)).href;

/** A catalog exercise; images resolve against its source's `assetBaseUrl` (none → no images). */
export function fromCatalog(e: Exercise, assetBaseUrl?: string): LibraryExercise {
  return {
    id: e.id,
    name: e.name,
    equipment: e.equipment,
    level: e.level,
    ...(e.mechanic ? { mechanic: e.mechanic } : {}),
    primaryMuscles: e.primaryMuscles,
    secondaryMuscles: e.secondaryMuscles,
    instructions: e.instructions,
    images: assetBaseUrl ? e.images.map((path) => photoUrl(path, assetBaseUrl)) : [],
    custom: false,
  };
}

export function fromCustom(row: CustomExercise): LibraryExercise {
  return {
    id: row.id,
    name: row.name,
    equipment: row.equipment,
    ...(row.level ? { level: row.level } : {}),
    primaryMuscles: row.primary_muscles,
    secondaryMuscles: row.secondary_muscles,
    instructions: row.instructions,
    images: [],
    custom: true,
  };
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Catalog exercises, muscles and image bases, filled from catalog chunks as they load. */
export class ExerciseLibrary {
  private readonly exercises = new Map<string, LibraryExercise>();
  private readonly muscleById = new Map<string, Muscle>();
  private readonly assetBase = new Map<string, string>();

  add(catalog: Pick<Catalog, "sources" | "muscles" | "exercises">): void {
    for (const s of catalog.sources) if (s.assetBaseUrl) this.assetBase.set(s.id, s.assetBaseUrl);
    for (const m of catalog.muscles) this.muscleById.set(m.id, m);
    for (const e of catalog.exercises) {
      this.exercises.set(e.id, fromCatalog(e, this.assetBase.get(e.source.source)));
    }
  }

  get(id: string): LibraryExercise | undefined {
    return this.exercises.get(id);
  }

  /** Every catalog exercise, A–Z. */
  all(): LibraryExercise[] {
    return [...this.exercises.values()].sort(byName);
  }

  /** Muscles, A–Z. */
  muscles(): Muscle[] {
    return [...this.muscleById.values()].sort(byName);
  }

  muscle(id: string): Muscle | undefined {
    return this.muscleById.get(id);
  }

  /** Display names by muscle id, for the muscle map. */
  muscleNames(): Record<string, string> {
    return Object.fromEntries([...this.muscleById.values()].map((m) => [m.id, m.name]));
  }
}

export interface ExerciseFilter {
  query?: string;
  group?: MuscleGroup | "";
  equipment?: Equipment | "";
  level?: Level | "";
  /** Ids of the exercises done lately, the latest first. */
  recent?: readonly string[];
}

/**
 * How well a name has the words as typed: 2 at its start, 1 further on, 0 not at all.
 * "pull up" also finds "Pullups".
 */
function wordsRank(name: string, query: string): number {
  const text = normalizeTerm(name);
  const at = ` ${text}`.indexOf(` ${query}`);
  if (at >= 0) return at === 0 ? 2 : 1;
  return query.includes(" ") && text.startsWith(query.replaceAll(" ", "")) ? 2 : 0;
}

/** Orders by place in `ids`; what isn't in there comes after. */
function byPlaceIn(ids: readonly string[]) {
  const place = new Map(ids.map((id, i) => [id, i]));
  const of = (e: LibraryExercise) => place.get(e.id) ?? ids.length;
  return (a: LibraryExercise, b: LibraryExercise) => of(a) - of(b);
}

/**
 * Filters the library. With a query, custom exercises whose name contains it come first,
 * then what the search finds (prefix and typo tolerant): names with the words as typed on
 * top, and among those the exercises done lately and the common ones. Without a query it's
 * A–Z, after the `recent` and common ones when `recent` is given. Muscle group matches an
 * exercise's primary muscles only.
 */
export function filterExercises(
  library: ExerciseLibrary,
  custom: readonly LibraryExercise[],
  filter: ExerciseFilter,
  search?: CatalogSearch,
): LibraryExercise[] {
  const query = filter.query?.trim() ?? "";
  const usual = byPlaceIn([...new Set([...(filter.recent ?? []), ...COMMON_EXERCISES])]);
  let list: LibraryExercise[];
  if (query) {
    const q = normalizeTerm(query);
    const own = custom.filter((e) => normalizeTerm(e.name).includes(q)).sort(byName);
    const find = (text: string) =>
      (search?.search(text, { kind: "exercise", limit: 1000 }) ?? [])
        .map((h) => library.get(h.id))
        .filter((e): e is LibraryExercise => e !== undefined);
    // "pull up" is also spelled "Pullups" in the library.
    const joined = q.includes(" ")
      ? find(q.replaceAll(" ", "")).filter((e) => wordsRank(e.name, q) > 0)
      : [];
    const hits = [...new Set([...find(query), ...joined])]
      // "bench": Barbell Bench Press before Bench Jump and Smith Machine Bench Press.
      .sort(
        (a, b) =>
          Math.sign(wordsRank(b.name, q)) - Math.sign(wordsRank(a.name, q)) ||
          usual(a, b) ||
          wordsRank(b.name, q) - wordsRank(a.name, q),
      );
    list = [...own, ...hits];
  } else {
    list = [...custom, ...library.all()].sort(byName);
    if (filter.recent) list.sort(usual);
  }
  const { group, equipment, level } = filter;
  return list.filter(
    (e) =>
      (!group || e.primaryMuscles.some((m) => library.muscle(m)?.group === group)) &&
      (!equipment || e.equipment.includes(equipment)) &&
      (!level || e.level === level),
  );
}
