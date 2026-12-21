import "fake-indexeddb/auto";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { loadCatalogOnce, useCatalog } from "./use-catalog.ts";

let db: GritleafDB;
let n = 0;
afterEach(async () => {
  await db.delete();
});

describe("loadCatalogOnce", () => {
  it("loads once per database and base URL", async () => {
    db = openDb(`use-catalog-${n++}`);
    const { fetch, requests } = serveBundle(await fixtureBundle());
    const a = await loadCatalogOnce({ db, fetch });
    const b = await loadCatalogOnce({ db, fetch });
    expect(b).toBe(a);
    expect(a.status).toBe("ready");
    expect(requests.filter((r) => r.endsWith("manifest.json"))).toHaveLength(1);
  });

  it("forgets a failed load so the next call tries again", async () => {
    db = openDb(`use-catalog-${n++}`);
    expect((await loadCatalogOnce({ db, fetch: offlineFetch })).status).toBe("error");
    const { fetch } = serveBundle(await fixtureBundle(), "/other/");
    expect((await loadCatalogOnce({ db, fetch, baseUrl: "/other/" })).status).toBe("ready");
    const { fetch: f2 } = serveBundle(await fixtureBundle());
    expect((await loadCatalogOnce({ db, fetch: f2 })).status).toBe("ready");
  });
});

describe("useCatalog", () => {
  it("goes from loading to ready", async () => {
    db = openDb(`use-catalog-${n++}`);
    const { fetch } = serveBundle(await fixtureBundle());
    const { result } = renderHook(() => useCatalog({ db, fetch }));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });
});
