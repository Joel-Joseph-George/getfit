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
 *
 * Spelling: Kerala and Indian foods are also indexed by how they sound (sound.ts).
 * That index only helps out when the normal one finds little, so it can't push
 * down a good match.
 */
import MiniSearch, { type SearchOptions as MiniSearchOptions, type SearchResult } from "minisearch";
import type { Catalog, Food } from "./schema.ts";
import { hasOtherNames, soundKeys } from "./sound.ts";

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

/** With fewer hits than this, foods that sound like the query are added. */
const FEW = 5;

/** Each food once, where it came first. */
function once(results: SearchResult[]): SearchResult[] {
  const seen = new Set<unknown>();
  return results.filter((r) => !seen.has(r.id) && seen.add(r.id));
}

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

  /** Kerala and Indian foods by sound. */
  private readonly sounds = new MiniSearch<Doc>({
    ...SEARCH_CONFIG,
    fields: [...SEARCH_CONFIG.fields],
    storeFields: [...SEARCH_CONFIG.storeFields],
    processTerm: (term) => soundKeys(normalizeTerm(term)),
  });

  /** Number of indexed foods + exercises. */
  get size(): number {
    return this.index.documentCount;
  }

  /** Indexes a catalog's foods and exercises. Rows already indexed are skipped. */
  add(catalog: Pick<Catalog, "foods" | "exercises">): void {
    const docs: Doc[] = [];
    /** Names of two or three words as one, like "noolputtu". */
    const joined = new Map<string, string>();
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
      const names = [f.name.replace(/\(.*/, "").trim(), ...f.aliases];
      joined.set(
        f.id,
        names
          .filter((n) => /^\S+( \S+){1,2}$/.test(n))
          .map((n) => n.replaceAll(" ", ""))
          .join(" "),
      );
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
    this.sounds.addAll(
      docs
        .filter((d) => (d.tier === "kerala" || d.tier === "indian") && !this.sounds.has(d.id))
        .map((d) => ({ ...d, aliases: `${d.aliases} ${joined.get(d.id) ?? ""}` })),
    );
  }

  search(query: string, options: SearchOptions = {}): SearchHit[] {
    const { kind, limit = 20, rawFirst } = options;
    const how: MiniSearchOptions = {
      ...SEARCH_CONFIG.searchOptions,
      ...(kind ? { filter: (r) => r["kind"] === kind } : {}),
      boostDocument: (_id, _term, stored) =>
        tierBoost(stored) * (rawFirst && stored?.["raw"] ? RAW_BOOST : 1),
    };
    const results = this.withSounds(query, this.index.search(query, how), how);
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

  private withSounds(query: string, found: SearchResult[], how: MiniSearchOptions): SearchResult[] {
    const words = normalizeTerm(query).split(/\s+/).filter(Boolean);
    // As typed, and not only something spelled a bit like it.
    const isAsTyped = (r: SearchResult) =>
      words.every((w) => r.terms.some((term) => term.startsWith(w)));
    const asTyped = found.filter(isAsTyped);
    // "Pathal" is known to be pathiri, so guesses at a typo don't count as enough.
    const enough = words.every(hasOtherNames) ? asTyped : found;
    if (asTyped.length > 0 && enough.length >= FEW) return this.withShortA(query, found, how);
    // Keys leave out most ways to misspell a word, so fewer typos on top of that.
    const bySound = { ...how, fuzzy: 0.15 };
    const alike = this.sounds.search(query, bySound);
    const all = [...asTyped, ...alike, ...found];
    // "Puttu kadala" is two dishes: show each of them when no Kerala dish is both.
    if (found.length === 0 && words.length > 1 && !alike.some((r) => r["tier"] === "kerala"))
      all.unshift(
        ...this.sounds
          .search(query, { ...bySound, combineWith: "OR" })
          .filter((r) => r["tier"] === "kerala"),
      );
    return once(all);
  }

  /** "Achaar" finds plenty, but all from the north: what it is with a short a, achar, goes third. */
  private withShortA(query: string, found: SearchResult[], how: MiniSearchOptions): SearchResult[] {
    const short = query.replace(/aa/gi, "a");
    if (
      short === query ||
      short.length < 4 ||
      found.slice(0, 3).some((r) => r["tier"] === "kerala")
    )
      return found;
    const kerala = this.index
      .search(short, { ...how, fuzzy: false })
      .filter((r) => r["tier"] === "kerala");
    return once([...found.slice(0, 2), ...kerala, ...found.slice(2)]);
  }
}
