import { afterEach, describe, expect, it } from "vitest";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { loadCatalog, type CatalogState } from "./catalog-loader.ts";
import { openDb, type GritleafDB } from "./db.ts";

let db: GritleafDB;
let n = 0;
afterEach(async () => {
  await db.delete();
});
const freshDb = () => (db = openDb(`loader-test-${n++}`));

function ready(state: CatalogState) {
  if (state.status !== "ready") throw new Error(`not ready: ${JSON.stringify(state)}`);
  return state;
}
const names = (state: CatalogState, q: string) =>
  ready(state)
    .search.search(q)
    .map((h) => h.name);

describe("loadCatalog", () => {
  it("downloads, verifies and stores first-use chunks, then lazy ones", async () => {
    freshDb();
    const bundle = await fixtureBundle();
    const { fetch, requests } = serveBundle(bundle);
    const state = ready(await loadCatalog({ db, fetch }));
    expect(state).toMatchObject({ version: 1, from: "network" });
    expect(names(state, "rice")).toEqual(["Rice flour"]);
    expect(names(state, "water")).toEqual([]);
    await state.lazy;
    expect(names(state, "water")).toEqual(["Water"]);
    expect(state.search.size).toBe(state.size + 1);
    expect(requests).toEqual([
      "/catalog/manifest.json",
      "/catalog/catalog-v1-core.json",
      "/catalog/catalog-v1-extra.json",
    ]);
    expect((await db.catalog_chunks.toArray()).map((c) => [c.name, c.version])).toEqual([
      ["core", 1],
      ["extra", 1],
    ]);
  });

  it("skips downloads when the stored version and checksum match", async () => {
    freshDb();
    const bundle = await fixtureBundle();
    await ready(await loadCatalog({ db, fetch: serveBundle(bundle).fetch })).lazy;
    const again = serveBundle(bundle);
    const state = ready(await loadCatalog({ db, fetch: again.fetch }));
    await state.lazy;
    expect(again.requests).toEqual(["/catalog/manifest.json"]);
    expect(names(state, "water")).toEqual(["Water"]);
  });

  it("downloads a new version and drops chunks it no longer lists", async () => {
    freshDb();
    await ready(await loadCatalog({ db, fetch: serveBundle(await fixtureBundle(1)).fetch })).lazy;
    await db.catalog_chunks.put({ name: "old", version: 1, checksum: "x", lazy: true, body: "" });
    const v2 = serveBundle(await fixtureBundle(2), "/cdn/");
    const state = ready(await loadCatalog({ db, fetch: v2.fetch, baseUrl: "/cdn/" }));
    expect(state.version).toBe(2);
    expect(v2.requests).toContain("/cdn/catalog-v2-core.json");
    expect(await db.catalog_chunks.get("old")).toBeUndefined();
  });

  it("falls back to the stored catalog offline", async () => {
    freshDb();
    await ready(await loadCatalog({ db, fetch: serveBundle(await fixtureBundle()).fetch })).lazy;
    const state = ready(await loadCatalog({ db, fetch: offlineFetch }));
    expect(state).toMatchObject({ version: 1, from: "device" });
    expect(names(state, "water")).toEqual(["Water"]);
    expect(names(state, "bench")).toEqual(["Barbell Bench Press"]);
  });

  it("works offline before lazy chunks arrived", async () => {
    freshDb();
    const bundle = await fixtureBundle();
    const { fetch } = serveBundle({
      ...bundle,
      files: { ...bundle.files, "catalog-v1-extra.json": undefined! },
    });
    await ready(await loadCatalog({ db, fetch })).lazy;
    const state = ready(await loadCatalog({ db, fetch: offlineFetch }));
    expect(names(state, "rice")).toEqual(["Rice flour"]);
    expect(names(state, "water")).toEqual([]);
  });

  it("reports an error offline with nothing stored", async () => {
    freshDb();
    const state = await loadCatalog({ db, fetch: offlineFetch });
    expect(state).toEqual({
      status: "error",
      message:
        "The library is not available offline yet. Connect to the internet and open this again.",
      cause: "Failed to fetch",
    });
  });

  it("rejects a chunk whose checksum doesn't match and keeps the old catalog", async () => {
    freshDb();
    await ready(await loadCatalog({ db, fetch: serveBundle(await fixtureBundle(1)).fetch })).lazy;
    const v2 = await fixtureBundle(2);
    const body = v2.files["catalog-v2-core.json"]!;
    // Same length, different content: passes the size check, fails the checksum.
    const tampered = body.replace("Rice flour", "Rice flxur");
    const state = await loadCatalog({
      db,
      fetch: serveBundle({ ...v2, files: { ...v2.files, "catalog-v2-core.json": tampered } }).fetch,
    });
    expect(ready(state)).toMatchObject({ version: 1, from: "device" });
    expect(names(state, "rice")).toEqual(["Rice flour"]);
  });

  it("reports a bad manifest or server error when nothing is stored", async () => {
    freshDb();
    const bad = (async () => new Response("{}")) as typeof fetch;
    expect(await loadCatalog({ db, fetch: bad })).toMatchObject({
      status: "error",
      cause: expect.stringContaining("not a catalog manifest"),
    });
    const bundle = await fixtureBundle();
    const missing = serveBundle({ ...bundle, files: {} });
    expect(await loadCatalog({ db, fetch: missing.fetch })).toMatchObject({
      status: "error",
      cause: expect.stringContaining("/catalog/catalog-v1-core.json: HTTP 404"),
    });
  });

  it("reports an error when the stored copy is corrupt", async () => {
    freshDb();
    await ready(await loadCatalog({ db, fetch: serveBundle(await fixtureBundle()).fetch })).lazy;
    await db.catalog_chunks.update("core", { body: "corrupt" });
    expect(await loadCatalog({ db, fetch: offlineFetch })).toMatchObject({ status: "error" });
    await db.catalog_chunks.delete("core");
    expect(await loadCatalog({ db, fetch: offlineFetch })).toMatchObject({ status: "error" });
  });

  it("reports chunks that don't merge", async () => {
    freshDb();
    const bundle = await fixtureBundle();
    const core = JSON.parse(bundle.files["catalog-v1-core.json"]!);
    // A second eager chunk with a conflicting copy of the same source.
    const { createChunkedBundle } = await import("@getfit/catalog");
    const clash = structuredClone(core);
    clash.sources[0].name = "Different";
    clash.foods = [];
    clash.recipes = [];
    clash.exercises = [];
    const bad = await createChunkedBundle(
      [
        { name: "core", lazy: false, catalog: core },
        { name: "clash", lazy: false, catalog: clash },
      ],
      { version: 1, createdAt: new Date() },
    );
    expect(await loadCatalog({ db, fetch: serveBundle(bad).fetch })).toMatchObject({
      status: "error",
      cause: expect.stringContaining("don't merge"),
    });
  });
});
