import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { loadCatalog } from "./catalog-loader.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { getLibraryAhead } from "./library-ahead.ts";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`library-ahead-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

describe("getLibraryAhead", () => {
  it("makes the library available offline", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetch } = serveBundle(await fixtureBundle());
    expect((await loadCatalog({ db, fetch: offlineFetch })).status).toBe("error");
    await getLibraryAhead({ db, fetch }, true);
    const state = await loadCatalog({ db, fetch: offlineFetch });
    expect(state).toMatchObject({ status: "ready", from: "device" });
  });

  it("asks for nothing when the library is there already", async () => {
    const first = serveBundle(await fixtureBundle());
    await loadCatalog({ db, fetch: first.fetch });
    const { fetch, requests } = serveBundle(await fixtureBundle());
    await getLibraryAhead({ db, fetch }, true);
    expect(requests).toEqual([]);
  });

  it("doesn't try without a connection", async () => {
    const { fetch, requests } = serveBundle(await fixtureBundle());
    await getLibraryAhead({ db, fetch }, false);
    expect(requests).toEqual([]);
  });

  it("tries again after a failed download", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await getLibraryAhead({ db, fetch: offlineFetch }, true);
    const { fetch, requests } = serveBundle(await fixtureBundle());
    await getLibraryAhead({ db, fetch }, true);
    expect(requests).not.toEqual([]);
  });
});
