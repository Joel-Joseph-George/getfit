/**
 * Turns the generated catalog parts (data/catalog/parts/*.json) into the
 * chunks of one catalog bundle.
 *
 * 1. Every part must pass the schema.
 * 2. Parts are merged and the whole catalog is validated together (Kerala
 *    recipes reference IFCT and USDA ingredients).
 * 3. The catalog is split into an eager `core` chunk and a lazy `world` chunk.
 */
import {
  Catalog,
  CATALOG_SCHEMA_VERSION,
  mergeCatalogs,
  validateCatalog,
  type ChunkInput,
  type Issue,
} from "@getfit/catalog";

export interface PartInput {
  /** File name without `.json`, e.g. `ifct`. */
  name: string;
  json: unknown;
}

export type AssembleResult =
  { ok: true; catalog: Catalog; warnings: Issue[] } | { ok: false; errors: Issue[] };

/** Parses, merges and validates parts. Never throws for bad input. */
export function assembleCatalog(parts: readonly PartInput[]): AssembleResult {
  const errors: Issue[] = [];
  const catalogs: Catalog[] = [];
  for (const part of parts) {
    const parsed = Catalog.safeParse(part.json);
    if (parsed.success) catalogs.push(parsed.data);
    else errors.push({ path: part.name, message: "does not match the catalog schema" });
  }
  if (parts.length === 0) errors.push({ path: "(parts)", message: "no catalog parts found" });
  if (errors.length > 0) return { ok: false, errors };

  const merged = mergeCatalogs(catalogs);
  if (!merged.ok) return { ok: false, errors: merged.errors };
  const result = validateCatalog(merged.catalog);
  if (!result.ok) return { ok: false, errors: result.errors };
  return { ok: true, catalog: result.catalog, warnings: result.warnings };
}

/** Sources whose foods go in the lazily loaded `world` chunk. */
export const isWorldSource = (source: string): boolean => source.startsWith("usda-");

/**
 * Splits a valid catalog into chunks:
 * - `core` (downloaded first): muscles, exercises, Kerala and Indian foods,
 *   recipes, plus every world food a core recipe uses as an ingredient — so
 *   `core` is a complete, valid catalog on its own;
 * - `world` (lazy): all other world foods.
 * Each chunk carries only the sources its rows use.
 */
export function splitChunks(catalog: Catalog): ChunkInput[] {
  const coreFoods = new Set(
    catalog.foods.filter((f) => !isWorldSource(f.source.source)).map((f) => f.id),
  );
  // Ingredients of core recipes stay in core (recipes only live in core).
  for (const r of catalog.recipes) for (const i of r.ingredients) coreFoods.add(i.food);

  const pick = (inCore: boolean): Catalog => {
    const foods = catalog.foods.filter((f) => coreFoods.has(f.id) === inCore);
    const exercises = inCore ? catalog.exercises : [];
    const recipes = inCore ? catalog.recipes : [];
    const used = new Set([...foods, ...exercises, ...recipes].map((row) => row.source.source));
    return {
      schemaVersion: CATALOG_SCHEMA_VERSION,
      sources: catalog.sources.filter((s) => used.has(s.id)),
      muscles: inCore ? catalog.muscles : [],
      exercises,
      foods,
      recipes,
    };
  };
  const world = pick(false);
  return [
    { name: "core", lazy: false, catalog: pick(true) },
    // A catalog without world foods has no world chunk.
    ...(world.foods.length > 0 ? [{ name: "world", lazy: true, catalog: world }] : []),
  ];
}
