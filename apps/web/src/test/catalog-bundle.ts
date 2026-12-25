import { Catalog, createChunkedBundle, type ChunkedBundle } from "@getfit/catalog";
import { sampleCatalog } from "@getfit/catalog/fixtures";

/**
 * A small chunked bundle built from the catalog test fixture: "core" (first
 * use) has the exercise, rice flour and coconut; "extra" (lazy) has water.
 * (Puttu and its recipe are left out: the recipe needs water from the other chunk.)
 */
export async function fixtureBundle(version = 1): Promise<ChunkedBundle> {
  // The shared fixture's muscle ids aren't ones the muscle map draws; use the
  // real catalog's ids so exercise pages show highlighted muscles.
  const full = Catalog.parse(
    JSON.parse(
      JSON.stringify(sampleCatalog())
        .replaceAll("muscle:pectorals", "muscle:chest")
        .replaceAll("muscle:front-deltoids", "muscle:shoulders"),
    ),
  );
  // Give a first-use food a Malayalam name and a counted unit, for the food screens.
  const flour = full.foods.find((f) => f.id === "food:test:rice-flour")!;
  flour.nameMl = "അരിപ്പൊടി";
  flour.portions = [{ id: "cup", label: "cup", grams: 120, isDefault: true }];
  const water = full.foods.find((f) => f.id === "food:test:water")!;
  const core: Catalog = {
    ...full,
    foods: full.foods.filter((f) => f !== water && f.id !== "food:test:puttu"),
    recipes: [],
  };
  const extra: Catalog = { ...full, muscles: [], exercises: [], foods: [water], recipes: [] };
  return createChunkedBundle(
    [
      { name: "core", lazy: false, catalog: core },
      { name: "extra", lazy: true, catalog: extra },
    ],
    { version, createdAt: new Date("2026-12-21T00:00:00.000Z") },
  );
}

/** A fetch that serves the bundle under `base`, counting requests by path. */
export function serveBundle(bundle: ChunkedBundle, base = "/catalog/") {
  const requests: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requests.push(url);
    const name = url.slice(base.length);
    const body = name === "manifest.json" ? JSON.stringify(bundle.manifest) : bundle.files[name];
    return body === undefined
      ? new Response("missing", { status: 404 })
      : new Response(body, { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, requests };
}

/** A fetch that always fails like a phone with no signal. */
export const offlineFetch = (async () => {
  throw new TypeError("Failed to fetch");
}) as typeof globalThis.fetch;
