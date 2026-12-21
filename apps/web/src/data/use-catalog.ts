import { useEffect, useState } from "react";
import { DEFAULT_CATALOG_BASE_URL, loadCatalog, type CatalogState } from "./catalog-loader.ts";
import type { GritleafDB } from "./db.ts";

/**
 * The catalog, loaded once per database and base URL and shared by every screen
 * that needs it, so moving between the exercise list and a detail page doesn't
 * load (and verify) the bundle again. A failed load is forgotten, so the next
 * screen tries again.
 */

export interface CatalogSource {
  db: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
}

const cache = new WeakMap<GritleafDB, Map<string, Promise<CatalogState>>>();

export function loadCatalogOnce({
  db,
  baseUrl = DEFAULT_CATALOG_BASE_URL,
  fetch,
}: CatalogSource): Promise<CatalogState> {
  let byUrl = cache.get(db);
  if (!byUrl) cache.set(db, (byUrl = new Map()));
  let pending = byUrl.get(baseUrl);
  if (!pending) {
    pending = loadCatalog({ db, baseUrl, ...(fetch ? { fetch } : {}) }).then((state) => {
      if (state.status === "error") byUrl.delete(baseUrl);
      return state;
    });
    byUrl.set(baseUrl, pending);
  }
  return pending;
}

export function useCatalog(source: CatalogSource): CatalogState {
  const [state, setState] = useState<CatalogState>({ status: "loading" });
  const { db, baseUrl, fetch } = source;
  useEffect(() => {
    let live = true;
    void loadCatalogOnce({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) }).then(
      (s) => live && setState(s),
    );
    return () => {
      live = false;
    };
  }, [db, baseUrl, fetch]);
  return state;
}
