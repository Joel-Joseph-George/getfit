/**
 * Offline search over the catalog (foods and exercises), shared by the web app
 * and the pipeline's tests.
 *
 * Built on MiniSearch (MIT, ~7 KB gzipped, no dependencies): an in-memory
 * inverted index with prefix and fuzzy matching and BM25 scoring. The index is
 * built on the device from the downloaded catalog (no prebuilt index to ship):
 * names and aliases are short, so indexing ~16k rows takes well under a second
 * even on a phone. World foods can be added later with `add` when their lazy
 * chunk arrives.
 *
 * Ranking: Kerala dishes first, then Indian foods (IFCT/INDB), then world
 * foods (USDA). Each document's BM25 score is multiplied by its tier's boost,
 * so a good Kerala match beats an equally good Indian or world match.
 */
import MiniSearch from "minisearch";
import type { Catalog, Food } from "./schema.ts";

export type SearchTier = "kerala" | "indian" | "world";
export type SearchKind = "food" | "exercise";

/** Score multipliers. A Kerala match needs to be 4× weaker to fall behind a world match. */
export const TIER_BOOST: Readonly<Record<SearchTier, number>> = {
  kerala: 4,
  indian: 2,
  world: 1,
};

/** With `rawFirst`, a raw food in any tier beats an equally good dish in a higher one. */
export const RAW_BOOST = 6;

const INDIAN_SOURCES = new Set(["ifct2017", "indb"]);

/** Which ranking tier a food belongs to: its cuisine, else its source (IFCT/INDB are Indian). */
export function foodTier(food: Pick<Food, "cuisine" | "source">): SearchTier {
  if (food.cuisine) return food.cuisine;
  return INDIAN_SOURCES.has(food.source.source) ? "indian" : "world";
}

interface Doc {
  id: string;
  kind: SearchKind;
  name: string;
  nameMl: string;
  aliases: string;
  tier: SearchTier | undefined;
  /** A single raw food, not a dish. */
  raw: boolean;
}

export interface SearchHit {
  id: string;
  kind: SearchKind;
  name: string;
  /** Set for foods. */
  tier?: SearchTier;
  score: number;
}

export interface SearchOptions {
  /** Only foods or only exercises. Default: both. */
  kind?: SearchKind;
  /** Max hits. Default 20. */
  limit?: number;
  /** Raw foods before dishes, for picking a recipe's ingredients. */
  rawFirst?: boolean;
}

const tierBoost = (stored: Record<string, unknown> | undefined) =>
  TIER_BOOST[stored?.["tier"] as SearchTier] ?? 1;

/**
 * Lower-cases and strips Latin accents ("Pâté" → "pate"). Only U+0300–U+036F
 * is removed, so Malayalam vowel signs survive; queries go through the same
 * steps, so Unicode-normalised forms always match.
 */
export function normalizeTerm(term: string): string {
  return term
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** MiniSearch settings, exported so the choice is visible and testable. */
export const SEARCH_CONFIG = {
  fields: ["name", "nameMl", "aliases"],
  storeFields: ["kind", "name", "tier", "raw"],
  processTerm: normalizeTerm,
  searchOptions: {
    boost: { name: 2, nameMl: 2, aliases: 1 },
    prefix: true,
    // One typo per ~5 letters ("puttu" ≈ "putu").
    fuzzy: 0.2,
    combineWith: "AND",
  },
} as const;

export class CatalogSearch {
  private readonly index = new MiniSearch<Doc>({
    ...SEARCH_CONFIG,
    fields: [...SEARCH_CONFIG.fields],
    storeFields: [...SEARCH_CONFIG.storeFields],
    searchOptions: {
      ...SEARCH_CONFIG.searchOptions,
      boostDocument: (_id, _term, stored) => tierBoost(stored),
    },
  });

  /** Number of indexed foods + exercises. */
  get size(): number {
    return this.index.documentCount;
  }

  /** Indexes a catalog's foods and exercises. Rows already indexed are skipped. */
  add(catalog: Pick<Catalog, "foods" | "exercises">): void {
    const docs: Doc[] = [];
    for (const e of catalog.exercises) {
      docs.push({
        id: e.id,
        kind: "exercise",
        name: e.name,
        nameMl: "",
        aliases: e.aliases.join(" "),
        tier: undefined,
        raw: false,
      });
    }
    for (const f of catalog.foods) {
      docs.push({
        id: f.id,
        kind: "food",
        name: f.name,
        nameMl: f.nameMl ?? "",
        aliases: f.aliases.join(" "),
        tier: foodTier(f),
        raw: f.kind === "ingredient",
      });
    }
    this.index.addAll(docs.filter((d) => !this.index.has(d.id)));
  }

  search(query: string, options: SearchOptions = {}): SearchHit[] {
    const { kind, limit = 20, rawFirst } = options;
    const results = this.index.search(query, {
      ...(kind ? { filter: (r) => r["kind"] === kind } : {}),
      ...(rawFirst
        ? {
            boostDocument: (_id, _term, stored) =>
              tierBoost(stored) * (stored?.["raw"] ? RAW_BOOST : 1),
          }
        : {}),
    });
    return results.slice(0, limit).map((r) => {
      const tier = r["tier"] as SearchTier | undefined;
      return {
        id: r.id as string,
        kind: r["kind"] as SearchKind,
        name: r["name"] as string,
        ...(tier ? { tier } : {}),
        score: r.score,
      };
    });
  }
}
