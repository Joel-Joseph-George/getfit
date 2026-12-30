import {
  Equipment as EquipmentEnum,
  normalizeTerm,
  type Catalog,
  type CatalogSearch,
  type Exercise,
  type Muscle,
} from "@getfit/catalog";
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
    images: assetBaseUrl ? e.images.map((path) => new URL(path, assetBaseUrl).href) : [],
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
}

/** 2: the name starts with these words, 1: has them further on, 0: only has them apart. */
function wordsRank(name: string, query: string): number {
  const at = ` ${normalizeTerm(name)}`.indexOf(` ${query}`);
  return at === 0 ? 2 : at > 0 ? 1 : 0;
}

/**
 * Filters the library. With a query, catalog exercises come in search order
 * (MiniSearch: prefix + typo tolerant), those with the words as typed on top, and
 * custom ones match on a name substring, listed first; without one, everything is A–Z. Muscle group matches an
 * exercise's primary muscles only.
 */
export function filterExercises(
  library: ExerciseLibrary,
  custom: readonly LibraryExercise[],
  filter: ExerciseFilter,
  search?: CatalogSearch,
): LibraryExercise[] {
  const query = filter.query?.trim() ?? "";
  let list: LibraryExercise[];
  if (query) {
    const q = normalizeTerm(query);
    const own = custom.filter((e) => normalizeTerm(e.name).includes(q)).sort(byName);
    const hits = (search?.search(query, { kind: "exercise", limit: 1000 }) ?? [])
      .map((h) => library.get(h.id))
      .filter((e): e is LibraryExercise => e !== undefined)
      // "barbell bench": Barbell Bench Press before Barbell Guillotine Bench Press.
      .sort((a, b) => wordsRank(b.name, q) - wordsRank(a.name, q));
    list = [...own, ...hits];
  } else {
    list = [...custom, ...library.all()].sort(byName);
  }
  const { group, equipment, level } = filter;
  return list.filter(
    (e) =>
      (!group || e.primaryMuscles.some((m) => library.muscle(m)?.group === group)) &&
      (!equipment || e.equipment.includes(equipment)) &&
      (!level || e.level === level),
  );
}
