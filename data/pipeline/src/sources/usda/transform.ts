import { CATALOG_SCHEMA_VERSION, type CatalogInput, type Issue } from "@getfit/catalog";
import { parse } from "csv-parse/sync";
import { slugify } from "../free-exercise-db/transform.ts";
import { NUTRIENT, WANTED_NUTRIENTS, type UsdaDataset } from "./upstream.ts";

type FoodInput = CatalogInput["foods"][number];
type PortionInput = NonNullable<FoodInput["portions"]>[number];
type Row = Record<string, string>;

/** The CSV tables of one FDC dataset, as text. */
export interface UsdaTables {
  food: string;
  food_nutrient: string;
  food_portion: string;
  measure_unit: string;
  nutrient: string;
  categories: string;
}

/** Maps a food_nutrient `nutrient_id` value to the FDC nutrient id. */
export function nutrientIdMapper(
  dataset: UsdaDataset,
  nutrientCsv: string,
): (key: string) => string | undefined {
  if (dataset.nutrientKey === "id") return (key) => key;
  const byNbr = new Map<string, string>();
  for (const r of csvRows(nutrientCsv)) {
    const nbr = r["nutrient_nbr"]?.trim();
    // normalise "203.0" → "203" so both spellings match
    if (nbr) byNbr.set(String(Number(nbr)), r["id"]!);
  }
  return (key) => byNbr.get(String(Number(key)));
}

export function csvRows(text: string, keep?: (r: Row) => boolean): Row[] {
  const options = { columns: true, skip_empty_lines: true, bom: true } as const;
  if (!keep) return parse(text, options) as Row[];
  // Drop unwanted rows while parsing to keep memory low on the 36 MB nutrient table.
  return parse(text, {
    ...options,
    on_record: (r: Row) => (keep(r) ? r : null),
  }) as Row[];
}

/** "" / missing → undefined; otherwise a finite non-negative number, or NaN when garbage. */
const num = (s: string | undefined): number | undefined => {
  if (s === undefined || s.trim() === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : Number.NaN;
};
const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;
const first = (...xs: (number | undefined)[]) =>
  xs.find((x) => x !== undefined && !Number.isNaN(x));

/** SR Legacy categories whose items are prepared dishes rather than ingredients. */
const DISH_CATEGORIES = new Set([
  "Fast Foods",
  "Meals, Entrees, and Side Dishes",
  "Restaurant Foods",
  "Soups, Sauces, and Gravies",
]);
const SKIP_CATEGORIES = new Set(["Quality Control Materials"]);

/**
 * FNDDS foods are "as eaten" but include single foods (raw banana); WWEIA
 * codes 3000–3999 are the mixed dishes, sandwiches, pizza and soups.
 */
export function kindOf(
  dataset: UsdaDataset,
  categoryId: string,
  category: string,
): FoodInput["kind"] {
  if (dataset.dataType === "survey_fndds_food") {
    const code = Number(categoryId);
    return code >= 3000 && code < 4000 ? "dish" : "ingredient";
  }
  if (category === "Branded Food Products Database") return "packaged";
  return DISH_CATEGORIES.has(category) ? "dish" : "ingredient";
}

/**
 * Per-100 g nutrients from FDC nutrient amounts. Carbohydrate is stored as
 * *available* carbohydrate (by difference minus fibre) to match IFCT.
 * Returns a reason string when a required value is missing.
 */
export function nutrientsFrom(n: ReadonlyMap<string, number>): FoodInput["per100g"] | string {
  const kcal = first(
    n.get(NUTRIENT.energyKcal),
    n.get(NUTRIENT.energyAtwaterSpecific),
    n.get(NUTRIENT.energyAtwaterGeneral),
  );
  const protein = n.get(NUTRIENT.protein);
  const fat = first(n.get(NUTRIENT.fat), n.get(NUTRIENT.fatNlea));
  const fibre = n.get(NUTRIENT.fibre);
  const byDiff = n.get(NUTRIENT.carbsByDifference);
  const carbs =
    byDiff !== undefined ? Math.max(0, byDiff - (fibre ?? 0)) : n.get(NUTRIENT.carbsBySummation);
  const missing = Object.entries({ energy: kcal, protein, fat, carbohydrate: carbs })
    .filter(([, v]) => v === undefined)
    .map(([k]) => k);
  if (missing.length > 0) return `missing ${missing.join(", ")}`;
  const sugar = first(n.get(NUTRIENT.sugars), n.get(NUTRIENT.sugarsNlea));
  const sodium = n.get(NUTRIENT.sodium);
  return {
    kcal: round(kcal!, 1),
    proteinG: round(protein!),
    carbsG: round(carbs!),
    fatG: round(fat!),
    ...(fibre !== undefined ? { fibreG: round(fibre) } : {}),
    ...(sugar !== undefined ? { sugarG: round(sugar) } : {}),
    ...(sodium !== undefined ? { sodiumMg: round(sodium, 1) } : {}),
  };
}

const formatAmount = (a: number) => (Number.isInteger(a) ? String(a) : String(round(a, 2)));

/** Human label for an FDC portion row, e.g. "1 cup, chopped" or "1 medium". */
export function portionLabel(p: Row, units: ReadonlyMap<string, string>): string {
  const desc = p["portion_description"]?.trim() ?? "";
  if (desc === "Quantity not specified") return "typical serving";
  if (desc) return desc;
  const amount = num(p["amount"]);
  const unit = units.get(p["measure_unit_id"] ?? "");
  const parts = [
    amount !== undefined && !Number.isNaN(amount) ? formatAmount(amount) : "",
    unit && unit !== "undetermined" ? unit : "",
    p["modifier"]?.trim() ?? "",
  ].filter(Boolean);
  return parts.join(" ").replace(/\s+,/g, ",");
}

/** FDC portion rows → catalog portions (unique ids, first is default). */
export function toPortions(
  rows: readonly Row[],
  units: ReadonlyMap<string, string>,
): PortionInput[] {
  const out: PortionInput[] = [];
  const ids = new Set<string>();
  const sorted = [...rows].sort((a, b) => (num(a["seq_num"]) ?? 1e9) - (num(b["seq_num"]) ?? 1e9));
  for (const r of sorted) {
    const raw = num(r["gram_weight"]);
    const grams = raw === undefined || Number.isNaN(raw) ? 0 : round(raw, 1);
    const label = portionLabel(r, units);
    // skip unweighed or sub-0.05 g portions (e.g. "1 dash"), which round to 0
    if (grams <= 0 || !label) continue;
    let id = slugify(label) || "portion";
    for (let i = 2; ids.has(id); i++) id = `${slugify(label) || "portion"}-${i}`;
    ids.add(id);
    out.push({ id, label, grams, isDefault: out.length === 0 });
  }
  return out;
}

export function importUsda(
  dataset: UsdaDataset,
  tables: UsdaTables,
): { catalog: CatalogInput; skipped: Issue[] } {
  const foods = csvRows(tables.food, (r) => r["data_type"] === dataset.dataType);
  const ids = new Set(foods.map((f) => f["fdc_id"]));

  const toNutrientId = nutrientIdMapper(dataset, tables.nutrient);
  const nutrients = new Map<string, Map<string, number>>();
  for (const r of csvRows(tables.food_nutrient, (r) => {
    if (!ids.has(r["fdc_id"] ?? "")) return false;
    const id = toNutrientId(r["nutrient_id"] ?? "");
    if (id === undefined || !WANTED_NUTRIENTS.has(id)) return false;
    r["nutrient_id"] = id;
    return true;
  })) {
    const amount = num(r["amount"]);
    if (amount === undefined || Number.isNaN(amount)) continue;
    const m = nutrients.get(r["fdc_id"]!) ?? new Map<string, number>();
    m.set(r["nutrient_id"]!, amount);
    nutrients.set(r["fdc_id"]!, m);
  }

  const portions = new Map<string, Row[]>();
  for (const r of csvRows(tables.food_portion, (r) => ids.has(r["fdc_id"] ?? ""))) {
    portions.set(r["fdc_id"]!, [...(portions.get(r["fdc_id"]!) ?? []), r]);
  }
  const units = new Map(csvRows(tables.measure_unit).map((r) => [r["id"]!, r["name"]!]));
  const { id: catId, description: catDesc } = dataset.categories;
  const categories = new Map(csvRows(tables.categories).map((r) => [r[catId]!, r[catDesc]!]));

  const skipped: Issue[] = [];
  const out: FoodInput[] = [];
  for (const f of foods) {
    const fdcId = f["fdc_id"]!;
    const name = f["description"]?.trim() ?? "";
    const at = `fdc:${fdcId}`;
    const categoryId = f["food_category_id"] ?? "";
    const category = categories.get(categoryId) ?? "Uncategorised";
    if (!/^\d+$/.test(fdcId) || !name) {
      skipped.push({ path: at, message: "missing fdc_id or description" });
      continue;
    }
    if (SKIP_CATEGORIES.has(category)) continue;
    const per100g = nutrientsFrom(nutrients.get(fdcId) ?? new Map());
    if (typeof per100g === "string") {
      skipped.push({ path: at, message: `"${name}": ${per100g}` });
      continue;
    }
    out.push({
      id: `food:usda:${fdcId}`,
      name,
      aliases: [],
      kind: kindOf(dataset, categoryId, category),
      cuisine: "world",
      category,
      per100g,
      portions: toPortions(portions.get(fdcId) ?? [], units),
      source: { source: dataset.sourceId, id: fdcId },
    });
  }

  return {
    catalog: {
      schemaVersion: CATALOG_SCHEMA_VERSION,
      sources: [
        {
          id: dataset.sourceId,
          name: dataset.name,
          url: "https://fdc.nal.usda.gov",
          licence: "CC0 1.0 (public domain)",
          attribution:
            "U.S. Department of Agriculture, Agricultural Research Service. FoodData Central.",
          version: dataset.release,
        },
      ],
      muscles: [],
      exercises: [],
      foods: out,
      recipes: [],
    },
    skipped,
  };
}
