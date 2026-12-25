import type { Macros } from "./foods.ts";
import { MAX_FOOD_NAME, type CustomFoodInput } from "./my-foods.ts";

/**
 * Looks up a packaged food by its barcode at Open Food Facts (#49), a database anyone
 * can edit. What comes back is a draft: the user checks it against the pack and saves it.
 */

/** Pinned: from v3.5 on, the answer has the nutrition in a different shape. */
const API = "https://world.openfoodfacts.org/api/v3.4/product/";
const FIELDS =
  "product_name,brands,serving_quantity,serving_quantity_unit,product_quantity_unit,nutriments";
const TIMEOUT_MS = 10_000;

/** What the food form starts with. Values that aren't known are left out, never guessed. */
export interface FoodDraft extends Pick<CustomFoodInput, "name" | "portion" | "barcode"> {
  values: Partial<Macros>;
  /** Its label is per 100 ml. */
  liquid?: boolean;
  from: "open-food-facts" | "no-numbers" | "unknown" | "pack";
}

/**
 * The barcode as it's stored, or undefined if it isn't one. The last digit is a check on
 * the others, so a misread or a typo is noticed. A 12-digit (American) code is the same
 * as the 13-digit one with a 0 in front.
 */
export function readBarcode(text: string): string | undefined {
  const digits = text.replace(/[\s-]/g, "");
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(digits)) return undefined;
  const sum = [...digits].reverse().reduce((t, d, i) => t + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  if (sum % 10 !== 0) return undefined;
  return digits.length === 12 ? `0${digits}` : digits;
}

const amount = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;
};
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** "Amul Butter": the brand goes in front, unless the name has it already. */
function nameOf(product: Record<string, unknown>): string {
  const name = text(product["product_name"]);
  const brand = text(product["brands"]).split(",")[0]!.trim();
  const full =
    !name || name.toLowerCase().includes(brand.toLowerCase()) ? name : `${brand} ${name}`;
  return full.slice(0, MAX_FOOD_NAME).trim();
}

function toDraft(barcode: string, product: Record<string, unknown>): FoodDraft {
  const nutriments = (product["nutriments"] ?? {}) as Record<string, unknown>;
  // Only the values as sold. Some products have "_prepared" ones, for the cooked dish.
  const found = {
    kcal: amount(nutriments["energy-kcal_100g"]),
    protein_g: amount(nutriments["proteins_100g"]),
    carbs_g: amount(nutriments["carbohydrates_100g"]),
    fat_g: amount(nutriments["fat_100g"]),
    fibre_g: amount(nutriments["fiber_100g"]),
  };
  const values = Object.fromEntries(
    Object.entries(found).filter(([, v]) => v !== undefined),
  ) as Partial<Macros>;
  const units = [product["serving_quantity_unit"], product["product_quantity_unit"]];
  const serving = amount(product["serving_quantity"]);
  return {
    barcode,
    name: nameOf(product),
    values,
    ...(serving ? { portion: { label: "serving", grams: serving } } : {}),
    ...(units.includes("ml") ? { liquid: true } : {}),
    from: Object.keys(values).length > 0 ? "open-food-facts" : "no-numbers",
  };
}

/** Asks Open Food Facts. Throws when it can't be reached or its answer makes no sense. */
export async function lookUpBarcode(barcode: string): Promise<FoodDraft> {
  const res = await fetch(`${API}${barcode}?fields=${FIELDS}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (res.status === 404) return { barcode, name: "", values: {}, from: "unknown" };
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`);
  const { product } = (await res.json()) as { product?: Record<string, unknown> | null };
  if (!product) return { barcode, name: "", values: {}, from: "unknown" };
  return toDraft(barcode, product);
}
