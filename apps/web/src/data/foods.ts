import type { Catalog, Food, Nutrients } from "@getfit/catalog";
import { round2 } from "../lib/numbers.ts";
import type { FoodLog, MacroTargets } from "./db.ts";

/**
 * Foods in the one shape the logging screens use (#28), whether they come from
 * the catalog or from an earlier log. Nutrition always comes from the source row.
 */

/** Energy and macros of an amount of food. Fibre is left out when the source has none. */
export type Macros = MacroTargets;

export interface FoodPortion {
  label: string;
  grams: number;
}

export interface LoggableFood {
  id: string;
  name: string;
  nameMl?: string;
  per100g: Macros;
  /** Counted units (piece, ladle, cup), the usual one first. Grams always work too. */
  portions: FoodPortion[];
  /** Short source tag: "Kerala recipe", "INDB", "IFCT", "USDA". */
  tag?: string;
  /** Full source name and notes, for "Where this comes from". */
  origin?: string;
}

/** How much of a food: always grams, plus the counted unit if one was used. */
export interface Amount {
  grams: number;
  portion_name?: string;
  portion_count?: number;
}

const macrosOf = (n: Nutrients): Macros => ({
  kcal: n.kcal,
  protein_g: n.proteinG,
  carbs_g: n.carbsG,
  fat_g: n.fatG,
  ...(n.fibreG !== undefined ? { fibre_g: n.fibreG } : {}),
});

const TAGS: Record<string, string> = { ifct2017: "IFCT", indb: "INDB" };

/** The source tag shown on a food's chip. */
export function sourceTag(food: Pick<Food, "cuisine" | "source">): string {
  if (food.cuisine === "kerala") return "Kerala recipe";
  const { source } = food.source;
  return TAGS[source] ?? (source.startsWith("usda") ? "USDA" : source);
}

export function foodFromCatalog(food: Food, sourceName?: string): LoggableFood {
  // The default portion first; the sort is stable, so the rest keep their order.
  const portions = [...food.portions].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  const origin = [sourceName, food.notes].filter(Boolean).join(". ");
  return {
    id: food.id,
    name: food.name,
    ...(food.nameMl ? { nameMl: food.nameMl } : {}),
    per100g: macrosOf(food.per100g),
    portions: portions.map(({ label, grams }) => ({ label, grams })),
    tag: sourceTag(food),
    ...(origin ? { origin } : {}),
  };
}

/** Nutrition of `grams` of a food, from its per-100 g values. */
export function macrosFor(per100g: Macros, grams: number): Macros {
  const at = (n: number) => round2((n * grams) / 100);
  return {
    kcal: at(per100g.kcal),
    protein_g: at(per100g.protein_g),
    carbs_g: at(per100g.carbs_g),
    fat_g: at(per100g.fat_g),
    ...(per100g.fibre_g !== undefined ? { fibre_g: at(per100g.fibre_g) } : {}),
  };
}

/** Totals. Foods with no fibre figure add nothing to fibre. */
export function sumMacros(list: readonly Macros[]): Required<Macros> {
  const sum = (pick: (m: Macros) => number) => round2(list.reduce((t, m) => t + pick(m), 0));
  return {
    kcal: sum((m) => m.kcal),
    protein_g: sum((m) => m.protein_g),
    carbs_g: sum((m) => m.carbs_g),
    fat_g: sum((m) => m.fat_g),
    fibre_g: sum((m) => m.fibre_g ?? 0),
  };
}

/** A logged food as it was then, for when the catalog isn't loaded or dropped it. */
export function foodFromLog(log: FoodLog): LoggableFood {
  return {
    id: log.food_id,
    name: log.name,
    per100g: macrosFor(log.nutrition, 10_000 / log.grams),
    portions:
      log.portion_name && log.portion_count
        ? [{ label: log.portion_name, grams: log.grams / log.portion_count }]
        : [],
  };
}

export const amountOf = (log: Amount): Amount => ({
  grams: log.grams,
  ...(log.portion_name && log.portion_count
    ? { portion_name: log.portion_name, portion_count: log.portion_count }
    : {}),
});

/** One of the usual unit, or 100 g for a food without one. */
export function defaultAmount(food: Pick<LoggableFood, "portions">): Amount {
  const portion = food.portions[0];
  return portion
    ? { grams: portion.grams, portion_name: portion.label, portion_count: 1 }
    : { grams: 100 };
}

/** The unit of quick calories (quick.ts): a meal known only by its numbers, not its weight. */
export const QUICK_UNIT = "quick entry";

const FRACTIONS: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾" };

/** 0.5 → "½", 1.5 → "1½", 2 → "2", 1.2 → "1.2". */
export function formatCount(n: number): string {
  const whole = Math.floor(n);
  const fraction = FRACTIONS[n - whole];
  return fraction ? `${whole || ""}${fraction}` : String(round2(n));
}

/**
 * "2 pieces"-style labels need plurals we can't guess, so: "2 × piece · 180 g", "1 piece · 90 g".
 * Many library portions already carry a count ("1 puttu", "4 pieces"), which mustn't show twice,
 * and some are only a weight ("100 g"), which the grams already say.
 */
export function formatAmount(a: Amount): string {
  if (a.portion_name === QUICK_UNIT) return "Quick entry";
  const grams = `${Math.round(a.grams * 10) / 10} g`;
  if (!a.portion_name || !a.portion_count || /^[\d.]+ ?g$/.test(a.portion_name)) return grams;
  const count = formatCount(a.portion_count);
  const name = a.portion_name.replace(/^1 /, "");
  if (/^\d/.test(name)) {
    return `${a.portion_count === 1 ? "" : `${count} × `}${name} · ${grams}`;
  }
  return `${count}${a.portion_count > 1 ? " ×" : ""} ${name} · ${grams}`;
}

/** Catalog foods by id, filled from catalog chunks as they load. */
export class FoodLibrary {
  private readonly foods = new Map<string, Food>();
  private readonly sourceNames = new Map<string, string>();

  add(catalog: Pick<Catalog, "sources" | "foods">): void {
    for (const s of catalog.sources) this.sourceNames.set(s.id, s.name);
    for (const f of catalog.foods) this.foods.set(f.id, f);
  }

  get(id: string): LoggableFood | undefined {
    const food = this.foods.get(id);
    return food && foodFromCatalog(food, this.sourceNames.get(food.source.source));
  }
}
