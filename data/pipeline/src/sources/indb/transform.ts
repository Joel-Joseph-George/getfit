import { CATALOG_SCHEMA_VERSION, formatPath, type CatalogInput, type Issue } from "@getfit/catalog";
import { z } from "zod";
import { energyFromMacros } from "../ifct/corrections.ts";
import { slugify } from "../free-exercise-db/transform.ts";
import { COMMIT, DRAINED_WATER, MAX_ENERGY_MACRO_GAP, REPO, SOURCE_ID } from "./upstream.ts";

type FoodInput = CatalogInput["foods"][number];

const num = z.number().finite().nonnegative();
const optionalNum = z.number().finite().nonnegative().nullish();

/** The INDB columns we use (per 100 g unless prefixed `unit_serving_`). */
export const IndbRow = z.object({
  food_code: z.string().regex(/^(ASC|BFP|OSR)\d{3}$/, "unexpected food code"),
  food_name: z.string().trim().min(1),
  primarysource: z.string().nullish(),
  energy_kj: num,
  energy_kcal: num,
  carb_g: num,
  protein_g: num,
  fat_g: num,
  freesugar_g: optionalNum,
  fibre_g: optionalNum,
  sodium_mg: optionalNum,
  servings_unit: z.string().trim().nullish(),
  unit_serving_energy_kj: optionalNum,
});
export type IndbRow = z.infer<typeof IndbRow>;

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/** Header row + data rows (as read from the sheet) → objects keyed by header. */
export function rowsToObjects(sheet: readonly (readonly unknown[])[]): Record<string, unknown>[] {
  const [header, ...rows] = sheet;
  if (!header || header.length === 0) throw new Error("INDB sheet has no header row");
  const keys = header.map((h) => String(h).trim());
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? null])));
}

/**
 * Expands "Suji/Rava dosa" → ["Suji dosa", "Rava dosa"] and
 * "Nariyal aur sem/phali" → ["Nariyal aur sem", "Nariyal aur phali"].
 * Anything else is split on "/" as-is.
 */
export function expandSlashes(text: string): string[] {
  const pieces = text
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (pieces.length < 2) return pieces;
  const words = pieces.map((p) => p.split(/\s+/));
  const first = words[0]!;
  const last = words[words.length - 1]!;
  const middleSingle = words.slice(1, -1).every((w) => w.length === 1);
  if (last.length > 1 && first.length === 1 && middleSingle) {
    const tail = last.slice(1).join(" ");
    return [...words.slice(0, -1).map((w) => `${w[0]} ${tail}`), pieces[pieces.length - 1]!];
  }
  if (first.length > 1 && last.length === 1 && middleSingle) {
    const head = first.slice(0, -1).join(" ");
    return [pieces[0]!, ...words.slice(1).map((w) => `${head} ${w[0]}`)];
  }
  return pieces;
}

/** "Beans with coconut (Nariyal aur sem/phali; Beans thoran)" → local/common names. */
export function aliasesFromName(name: string): string[] {
  const out: string[] = [];
  for (const m of name.matchAll(/\(([^()]+)\)/g)) {
    for (const part of m[1]!.split(/[;,]/)) {
      for (const a of expandSlashes(part)) {
        if (a.length > 1 && !/^with\b/i.test(a)) out.push(a);
      }
    }
  }
  return [...new Set(out)];
}

/** Grams in one serving unit, from the per-serving vs per-100 g energy ratio. */
export function servingGrams(row: IndbRow): number | undefined {
  if (!row.servings_unit || row.energy_kj <= 0 || !row.unit_serving_energy_kj) return undefined;
  const g = (row.unit_serving_energy_kj / row.energy_kj) * 100;
  return Number.isFinite(g) && g >= 1 ? round(g, 0) : undefined;
}

/**
 * Deep-fried recipes whose energy counts the whole pan of frying oil.
 *
 * The cookbooks list frying fat with no amount ("Fat — for frying",
 * "Oil — to fry"). INDB filled in a full pan (usually 240–480 ml), and
 * INDB.do adds every ingredient gram to the recipe with no oil-absorption
 * step, so per 100 g and per serving both count all of that oil as eaten
 * (for example, Potato pakora is 72 g fat per 100 g). We can't know how
 * much oil the food really absorbs, so these recipes are excluded.
 * A small guess (2 tbsp, as for masala dosa) is a shallow fry that is
 * plausibly eaten, so only full-pan guesses of DEEP_FRY_MIN_ML or more count.
 *
 * Input: the recipes.xlsx sheet. Returns recipe code → the oil INDB assumed.
 */
export const DEEP_FRY_MIN_ML = 240;

/** Millilitres for INDB's oil units (1 cup = 240 ml, as in INDB.do). Unknown → 0. */
function oilMl(amount: unknown, unit: unknown): number {
  const n = typeof amount === "number" ? amount : Number(amount);
  const perUnit: Record<string, number> = { ml: 1, C: 240, tbsp: 15, tsp: 5 };
  return Number.isFinite(n) ? n * (perUnit[String(unit)] ?? 0) : 0;
}

export function fryingOilGuesses(sheet: readonly (readonly unknown[])[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rowsToObjects(sheet)) {
    const code = String(r["recipe_code"] ?? "");
    const text = `${String(r["ingredient_name_org"] ?? "")} ${String(r["amount_org"] ?? "")}`;
    const fat = String(r["food_code"] ?? "").startsWith("T"); // INDB's oils/fats group
    const noAmountInSource = !/\d/.test(String(r["amount_org"] ?? ""));
    const fullPan = oilMl(r["amount"], r["unit"]) >= DEEP_FRY_MIN_ML;
    if (fat && noAmountInSource && fullPan && /\bfry(ing|ng)?\b/i.test(text)) {
      out.set(code, `${String(r["amount"])} ${String(r["unit"])} ${String(r["food_name"])}`);
    }
  }
  return out;
}

/** Relative gap between stated kcal and kcal implied by macros (0 = consistent). */
export function energyGap(row: IndbRow): number {
  const implied = energyFromMacros(row.protein_g, row.carb_g, row.fat_g);
  if (implied === 0) return row.energy_kcal === 0 ? 0 : 1;
  return Math.abs(row.energy_kcal - implied) / implied;
}

export function toFood(row: IndbRow): FoodInput {
  const grams = servingGrams(row);
  return {
    id: `food:indb:${row.food_code.toLowerCase()}`,
    name: row.food_name,
    aliases: aliasesFromName(row.food_name),
    kind: "dish",
    // INDB mixes Indian and Western recipes; cuisine tags are curated later (#16).
    category: "Recipes",
    per100g: {
      kcal: round(row.energy_kcal, 1),
      proteinG: round(row.protein_g),
      carbsG: round(row.carb_g),
      fatG: round(row.fat_g),
      ...(row.fibre_g != null ? { fibreG: round(row.fibre_g) } : {}),
      ...(row.freesugar_g != null ? { sugarG: round(row.freesugar_g) } : {}),
      ...(row.sodium_mg != null ? { sodiumMg: round(row.sodium_mg, 1) } : {}),
    },
    portions:
      grams && row.servings_unit
        ? [{ id: slugify(row.servings_unit), label: row.servings_unit, grams, isDefault: true }]
        : [],
    source: { source: SOURCE_ID, id: row.food_code },
  };
}

export function importIndb(
  sheet: readonly (readonly unknown[])[],
  recipesSheet: readonly (readonly unknown[])[],
): {
  catalog: CatalogInput;
  skipped: Issue[];
} {
  const skipped: Issue[] = [];
  const foods: FoodInput[] = [];
  const seen = new Set<string>();
  const fryingOil = fryingOilGuesses(recipesSheet);
  rowsToObjects(sheet).forEach((raw, i) => {
    const parsed = IndbRow.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      skipped.push({
        path: formatPath([i, ...(first?.path ?? [])]),
        message: first?.message ?? "invalid row",
      });
      return;
    }
    const row = parsed.data;
    const gap = energyGap(row);
    if (gap > MAX_ENERGY_MACRO_GAP) {
      skipped.push({
        path: `[${i}]`,
        message: `${row.food_code} "${row.food_name}": unreliable — ${row.energy_kcal.toFixed(0)} kcal vs ${energyFromMacros(row.protein_g, row.carb_g, row.fat_g).toFixed(0)} kcal from macros`,
      });
      return;
    }
    const water = DRAINED_WATER[row.food_code];
    if (water) {
      skipped.push({
        path: `[${i}]`,
        message: `${row.food_code} "${row.food_name}": drained water — ${water}`,
      });
      return;
    }
    const oil = fryingOil.get(row.food_code);
    if (oil) {
      skipped.push({
        path: `[${i}]`,
        message: `${row.food_code} "${row.food_name}": deep-fried — counts all frying oil (${oil}, no amount in source recipe)`,
      });
      return;
    }
    if (seen.has(row.food_code)) {
      skipped.push({ path: `[${i}]`, message: `duplicate food code "${row.food_code}"` });
      return;
    }
    seen.add(row.food_code);
    foods.push(toFood(row));
  });
  return {
    catalog: {
      schemaVersion: CATALOG_SCHEMA_VERSION,
      sources: [
        {
          id: SOURCE_ID,
          name: "Indian Nutrient Databank (INDB)",
          url: `https://github.com/${REPO}`,
          licence: "Not stated by the authors (use approved by project owner)",
          attribution:
            "Recipe nutrition: Indian Nutrient Databank — Vijayakumar A. et al., Current Developments in Nutrition, 2024",
          version: COMMIT,
        },
      ],
      muscles: [],
      exercises: [],
      foods,
      recipes: [],
    },
    skipped,
  };
}
