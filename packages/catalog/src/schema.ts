/**
 * Catalog schema: the shared, read-only reference data every device downloads
 * (exercises, muscles, foods, recipes). User data is NOT part of the catalog.
 *
 * Objects are strict: unknown keys are rejected so typos in source data fail
 * loudly instead of being silently dropped.
 */
import { z } from "./zod.ts";

/** Current catalog format. Bump when the shape changes incompatibly. */
export const CATALOG_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------

const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";

/** `muscle:<slug>`, e.g. `muscle:pectorals`. */
export const MuscleId = z
  .string()
  .regex(new RegExp(`^muscle:${SLUG}$`), "must look like muscle:<slug>");
/** `ex:<slug>`, e.g. `ex:barbell-bench-press`. */
export const ExerciseId = z.string().regex(new RegExp(`^ex:${SLUG}$`), "must look like ex:<slug>");
/** `food:<source>:<slug>`, e.g. `food:ifct:a001`, `food:kerala:puttu`. */
export const FoodId = z
  .string()
  .regex(new RegExp(`^food:${SLUG}:${SLUG}$`), "must look like food:<source>:<slug>");
/** `recipe:<slug>`, e.g. `recipe:kerala-puttu`. */
export const RecipeId = z
  .string()
  .regex(new RegExp(`^recipe:${SLUG}$`), "must look like recipe:<slug>");
/** Registered data source id, e.g. `ifct2017`, `usda-fdc`, `getfit-kerala`. */
export const SourceId = z.string().regex(new RegExp(`^${SLUG}$`), "must be a lowercase slug");

const nonEmpty = z.string().trim().min(1);
const nonNegative = z.number().finite().nonnegative();

// ---------------------------------------------------------------------------
// Sources (provenance + licence)
// ---------------------------------------------------------------------------

export const Source = z.strictObject({
  id: SourceId,
  name: nonEmpty,
  url: z.url(),
  /** SPDX id or short licence name, e.g. "Unlicense", "CC-BY-SA-4.0", "Public domain". */
  licence: nonEmpty,
  /** Text the app must show when attribution is required. */
  attribution: nonEmpty.optional(),
  /** Version / release of the upstream dataset that was imported (e.g. a commit SHA). */
  version: nonEmpty.optional(),
  /**
   * What relative asset paths (exercise images) from this source resolve against: a full URL,
   * or a folder of the site that serves the app ("/exercise-photos/v1/").
   */
  assetBaseUrl: z.union([z.url(), z.string().regex(/^(\/[\w.-]+)+\/$/)]).optional(),
});

/** Where one row came from. `id` is the row's id in the upstream dataset. */
export const SourceRef = z.strictObject({
  source: SourceId,
  id: nonEmpty,
});

// ---------------------------------------------------------------------------
// Muscles
// ---------------------------------------------------------------------------

export const MuscleGroup = z.enum(["chest", "back", "shoulders", "arms", "core", "legs", "neck"]);

export const Muscle = z.strictObject({
  id: MuscleId,
  name: nonEmpty,
  group: MuscleGroup,
  /** Which body view(s) the muscle is drawn on in the muscle map. */
  views: z.array(z.enum(["front", "back"])).min(1),
});

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

export const Equipment = z.enum([
  "barbell",
  "dumbbell",
  "kettlebell",
  "machine",
  "cable",
  "band",
  "bodyweight",
  "ez-bar",
  "smith-machine",
  "medicine-ball",
  "exercise-ball",
  "foam-roll",
  "other",
]);

export const ExerciseCategory = z.enum([
  "strength",
  "cardio",
  "stretching",
  "plyometrics",
  "powerlifting",
  "olympic",
  "strongman",
]);

/** Lets variations (flat / incline / dumbbell bench) roll up in stats. */
export const MovementPattern = z.enum([
  "horizontal-push",
  "vertical-push",
  "horizontal-pull",
  "vertical-pull",
  "squat",
  "hinge",
  "lunge",
  "carry",
  "core",
  "isolation-upper",
  "isolation-lower",
  "cardio",
  "mobility",
  "other",
]);

export const Exercise = z.strictObject({
  id: ExerciseId,
  name: nonEmpty,
  aliases: z.array(nonEmpty).default([]),
  category: ExerciseCategory,
  movementPattern: MovementPattern,
  equipment: z.array(Equipment).min(1),
  level: z.enum(["beginner", "intermediate", "expert"]),
  mechanic: z.enum(["compound", "isolation"]).optional(),
  primaryMuscles: z.array(MuscleId).min(1),
  secondaryMuscles: z.array(MuscleId).default([]),
  instructions: z.array(nonEmpty).default([]),
  /** Paths relative to the catalog's image base URL. */
  images: z.array(nonEmpty).default([]),
  source: SourceRef,
});

// ---------------------------------------------------------------------------
// Foods
// ---------------------------------------------------------------------------

/** Nutrition per 100 g edible portion. */
export const Nutrients = z.strictObject({
  kcal: nonNegative,
  proteinG: nonNegative,
  carbsG: nonNegative,
  fatG: nonNegative,
  fibreG: nonNegative.optional(),
  sugarG: nonNegative.optional(),
  sodiumMg: nonNegative.optional(),
});

/** A named serving such as "1 piece" or "1 ladle". */
export const Portion = z.strictObject({
  /** Machine name, e.g. `piece`, `ladle`, `cup`, `plate`, `tbsp`. */
  id: z.string().regex(new RegExp(`^${SLUG}$`)),
  /** Display label, e.g. "piece (medium)". */
  label: nonEmpty,
  grams: z.number().finite().positive(),
  isDefault: z.boolean().default(false),
  /** Where the weight comes from, e.g. "recipe makes 12 appams: yield ÷ 12". */
  note: nonEmpty.optional(),
});

export const Cuisine = z.enum(["kerala", "indian", "world"]);

export const Food = z.strictObject({
  id: FoodId,
  name: nonEmpty,
  /** Malayalam name, searchable. */
  nameMl: nonEmpty.optional(),
  aliases: z.array(nonEmpty).default([]),
  kind: z.enum(["ingredient", "dish", "packaged"]),
  cuisine: Cuisine.optional(),
  category: nonEmpty,
  per100g: Nutrients,
  portions: z.array(Portion).default([]),
  /** Set when nutrition was computed from a catalog recipe. */
  recipe: RecipeId.optional(),
  /** Provenance notes, e.g. a documented correction of a source value. */
  notes: nonEmpty.optional(),
  source: SourceRef,
});

// ---------------------------------------------------------------------------
// Recipes (how dish nutrition is derived)
// ---------------------------------------------------------------------------

export const RecipeIngredient = z.strictObject({
  food: FoodId,
  /** Raw weight used in the recipe. */
  grams: z.number().finite().positive(),
  note: nonEmpty.optional(),
});

export const Recipe = z.strictObject({
  id: RecipeId,
  /** The dish food row whose nutrition this recipe produces. */
  food: FoodId,
  ingredients: z.array(RecipeIngredient).min(1),
  /** Total cooked weight; when absent, raw total weight is used. */
  cookedYieldG: z.number().finite().positive().optional(),
  notes: nonEmpty.optional(),
  source: SourceRef,
});

// ---------------------------------------------------------------------------
// Catalog (the content of one bundle)
// ---------------------------------------------------------------------------

export const Catalog = z.strictObject({
  schemaVersion: z.literal(CATALOG_SCHEMA_VERSION),
  sources: z.array(Source).min(1),
  muscles: z.array(Muscle),
  exercises: z.array(Exercise),
  foods: z.array(Food),
  recipes: z.array(Recipe),
});

export type Source = z.infer<typeof Source>;
export type SourceRef = z.infer<typeof SourceRef>;
export type Muscle = z.infer<typeof Muscle>;
export type Exercise = z.infer<typeof Exercise>;
export type Nutrients = z.infer<typeof Nutrients>;
export type Portion = z.infer<typeof Portion>;
export type Food = z.infer<typeof Food>;
export type RecipeIngredient = z.infer<typeof RecipeIngredient>;
export type Recipe = z.infer<typeof Recipe>;
export type Catalog = z.infer<typeof Catalog>;
/** Catalog as authored (defaults not yet applied). */
export type CatalogInput = z.input<typeof Catalog>;
