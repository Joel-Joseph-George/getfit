import { CATALOG_SCHEMA_VERSION, formatPath, type CatalogInput, type Issue } from "@getfit/catalog";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { ENERGY_CORRECTIONS, energyFromMacros, ZERO_ENERGY_NOTE } from "./corrections.ts";
import { KJ_PER_KCAL, PACKAGE_VERSION, SOURCE_ID } from "./upstream.ts";

type FoodInput = CatalogInput["foods"][number];

const required = z
  .string()
  .trim()
  .min(1, "missing value")
  .transform(Number)
  .pipe(z.number().finite().nonnegative());
/** Blank or absent → undefined; otherwise a finite, non-negative number. */
const optional = z
  .string()
  .optional()
  .transform((s) => (s === undefined || s.trim() === "" ? undefined : Number(s)))
  .pipe(z.number().finite().nonnegative().optional());

/** The IFCT columns we use, keyed by their short codes. Values are per 100 g edible portion. */
export const IfctRow = z.object({
  code: z.string().regex(/^[A-Z]\d{3}$/, "unexpected food code"),
  name: z.string().trim().min(1),
  scie: z.string().default(""),
  lang: z.string().default(""),
  grup: z.string().trim().min(1),
  /** Energy, kJ */
  enerc: required,
  protcnt: required,
  fatce: required,
  /** Available carbohydrate (excludes fibre) */
  choavldf: required,
  fibtg: optional,
  /** Free sugars, g */
  fsugar: optional,
  /** Sodium, g */
  na: optional,
});
export type IfctRow = z.infer<typeof IfctRow>;

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * Parses the IFCT CSV. Headers look like "Energy; enerc"; we key by the code
 * after "; ".
 * @throws Error if the CSV can't be parsed at all.
 */
export function parseIfctCsv(text: string): Record<string, string>[] {
  return parse(text, {
    columns: (header: string[]) => header.map((h) => h.split("; ").at(-1)!.trim()),
    skip_empty_lines: true,
    bom: true,
  }) as Record<string, string>[];
}

/** "Brinjal-4" → "Brinjal (sample 4)"; IFCT numbers regional samples of one food. */
export function displayName(name: string): string {
  return name.trim().replace(/-(\d+)$/, " (sample $1)");
}

/**
 * Local names ("A. Bengena; H. Baingan; Mal. Vazhuthiniga.") → searchable
 * aliases without the language prefix, plus the scientific name.
 */
/** A language tag such as "H.", "Mal.", "Kash." (IFCT's local-name prefixes). */
const LANG_TAG = /^[A-Z][a-z]{0,4}\.$/;

/**
 * Local names ("A. Bengena; H. Baingan; Kan. Togari bele, Kash., H. Arhar dal.")
 * → clean, searchable aliases without language tags, plus the scientific name.
 */
export function aliases(lang: string, scientific: string): string[] {
  const names: string[] = [];
  for (const part of lang.split(";")) {
    for (let piece of part.split(",")) {
      piece = piece.trim();
      // drop any leading language tags ("Kash. H. Arhar dal" → "Arhar dal")
      let words = piece.split(/\s+/);
      while (words.length > 0 && LANG_TAG.test(words[0]!)) words = words.slice(1);
      const name = words.join(" ").replace(/\.$/, "").trim();
      // skip notes like "[Place of collection: Kolkata]" and labels like "Common. Ray-finned fish"
      if (name.length > 1 && !/[[\]:]/.test(name) && !/^Common\b/.test(name)) names.push(name);
    }
  }
  if (scientific.trim()) names.push(scientific.trim());
  return [...new Set(names)];
}

/** Energy in kcal, applying the documented corrections. */
export function energy(row: IfctRow): { kcal: number; note?: string } {
  const computed = () =>
    round(energyFromMacros(row.protcnt, row.choavldf, row.fatce, row.fibtg ?? 0), 1);
  const correction = ENERGY_CORRECTIONS[row.code];
  if (correction) return { kcal: computed(), note: correction };
  if (row.enerc === 0 && row.protcnt + row.choavldf + row.fatce > 0)
    return { kcal: computed(), note: ZERO_ENERGY_NOTE };
  return { kcal: round(row.enerc / KJ_PER_KCAL, 1) };
}

export function toFood(row: IfctRow): FoodInput {
  const { kcal, note } = energy(row);
  return {
    id: `food:ifct:${row.code.toLowerCase()}`,
    name: displayName(row.name),
    aliases: aliases(row.lang, row.scie),
    kind: "ingredient",
    category: row.grup,
    per100g: {
      kcal,
      proteinG: round(row.protcnt),
      carbsG: round(row.choavldf),
      fatG: round(row.fatce),
      ...(row.fibtg !== undefined ? { fibreG: round(row.fibtg) } : {}),
      ...(row.fsugar !== undefined ? { sugarG: round(row.fsugar) } : {}),
      ...(row.na !== undefined ? { sodiumMg: round(row.na * 1000, 1) } : {}),
    },
    ...(note ? { notes: note } : {}),
    source: { source: SOURCE_ID, id: row.code },
  };
}

export function importIfct(csvText: string): { catalog: CatalogInput; skipped: Issue[] } {
  const skipped: Issue[] = [];
  const foods: FoodInput[] = [];
  const seen = new Set<string>();
  parseIfctCsv(csvText).forEach((raw, i) => {
    const parsed = IfctRow.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      skipped.push({
        path: formatPath([i, ...(first?.path ?? [])]),
        message: first?.message ?? "invalid row",
      });
      return;
    }
    const food = toFood(parsed.data);
    if (seen.has(food.id)) {
      skipped.push({ path: `[${i}]`, message: `duplicate food code "${parsed.data.code}"` });
      return;
    }
    seen.add(food.id);
    foods.push(food);
  });
  return {
    catalog: {
      schemaVersion: CATALOG_SCHEMA_VERSION,
      sources: [
        {
          id: SOURCE_ID,
          name: "Indian Food Composition Tables 2017",
          url: "https://www.nin.res.in/",
          licence: "MIT (@ifct2017/compositions 2.0.9); data © ICMR–NIN",
          attribution:
            "Nutrient data: Indian Food Composition Tables 2017, ICMR–National Institute of Nutrition, Hyderabad",
          version: PACKAGE_VERSION,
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
