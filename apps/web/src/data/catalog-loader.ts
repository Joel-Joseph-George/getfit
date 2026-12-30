import {
  CatalogSearch,
  ChunkedManifest,
  mergeCatalogs,
  readChunk,
  type Catalog,
  type ChunkInfo,
  type ReadChunkError,
} from "@getfit/catalog";
import type { GritleafDB, StoredChunk } from "./db.ts";
import { ExerciseLibrary } from "./exercises.ts";
import { FoodLibrary } from "./foods.ts";

/**
 * Loads the read-only catalog: downloads the chunked bundle (see
 * packages/catalog/src/chunks.ts), verifies every chunk, keeps it in IndexedDB
 * and builds the search index. A chunk already stored with the same version and
 * checksum is not downloaded again. Offline (or when the server sends something
 * bad), the stored chunks are used instead.
 */

/** Where the bundle lives until real hosting arrives (#37). */
export const DEFAULT_CATALOG_BASE_URL: string =
  import.meta.env["VITE_CATALOG_BASE_URL"] ?? "/catalog/";

const MANIFEST_KEY = "catalog-manifest";

export type CatalogState =
  | { status: "loading" }
  | {
      status: "ready";
      version: number;
      /** "network" = checked against the server now; "device" = stored copy only. */
      from: "network" | "device";
      search: CatalogSearch;
      /** Exercises, muscles and image bases for the exercise screens. */
      library: ExerciseLibrary;
      /** Foods for the logging screens. */
      foods: FoodLibrary;
      /** Foods + exercises indexed so far. */
      size: number;
      /** Resolves when lazy chunks are in the index (or failed to load). */
      lazy: Promise<void>;
    }
  /** `message` is for people, `cause` for finding out what went wrong. */
  | { status: "error"; message: string; cause: string };

export interface LoadCatalogOptions {
  db: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
}

class LoadError extends Error {}

function describe(error: ReadChunkError): string {
  return error.kind === "unknown-chunk" ? `unknown chunk ${error.name}` : error.kind;
}

async function fetchText(f: typeof fetch, url: string): Promise<string> {
  const res = await f(url);
  if (!res.ok) throw new LoadError(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** Checks a chunk body against the manifest and returns its catalog. */
async function verify(manifest: ChunkedManifest, name: string, body: string): Promise<Catalog> {
  const result = await readChunk(manifest, name, body);
  if (!result.ok) throw new LoadError(`chunk ${name}: ${describe(result.error)}`);
  return result.catalog;
}

/**
 * The stored body if it matches this manifest's chunk, else a verified download.
 * `row` is set when the chunk was downloaded and still needs storing.
 */
async function loadChunk(
  db: GritleafDB,
  f: typeof fetch,
  baseUrl: string,
  manifest: ChunkedManifest,
  info: ChunkInfo,
): Promise<{ catalog: Catalog; row?: StoredChunk }> {
  const stored = await db.catalog_chunks.get(info.name);
  if (stored && stored.version === manifest.version && stored.checksum === info.checksum) {
    return { catalog: await verify(manifest, info.name, stored.body) };
  }
  const body = await fetchText(f, baseUrl + info.file);
  const catalog = await verify(manifest, info.name, body);
  const { name, checksum, lazy } = info;
  return { catalog, row: { name, version: manifest.version, checksum, lazy, body } };
}

function buildIndex(catalogs: Catalog[]): {
  search: CatalogSearch;
  library: ExerciseLibrary;
  foods: FoodLibrary;
} {
  const merged = mergeCatalogs(catalogs);
  if (!merged.ok) throw new LoadError(`catalog chunks don't merge: ${merged.errors[0]!.message}`);
  const search = new CatalogSearch();
  search.add(merged.catalog);
  const library = new ExerciseLibrary();
  library.add(merged.catalog);
  const foods = new FoodLibrary();
  foods.add(merged.catalog);
  return { search, library, foods };
}

/** Online path: fresh manifest, download what changed, store. */
async function loadFromNetwork(
  db: GritleafDB,
  f: typeof fetch,
  baseUrl: string,
): Promise<CatalogState> {
  const parsed = ChunkedManifest.safeParse(
    JSON.parse(await fetchText(f, `${baseUrl}manifest.json`)),
  );
  if (!parsed.success) throw new LoadError("manifest.json is not a catalog manifest");
  const manifest = parsed.data;

  const eager: { catalog: Catalog; row?: StoredChunk }[] = [];
  for (const chunk of manifest.chunks.filter((c) => !c.lazy)) {
    eager.push(await loadChunk(db, f, baseUrl, manifest, chunk));
  }
  const { search, library, foods } = buildIndex(eager.map((e) => e.catalog));
  // Every first-use chunk is verified: store them and switch to the new version in
  // one go, so a failed download never leaves a half-updated catalog on the device.
  const names = new Set(manifest.chunks.map((c) => c.name));
  await db.transaction("rw", db.catalog_chunks, db.meta, async () => {
    await db.catalog_chunks.bulkPut(eager.flatMap((e) => (e.row ? [e.row] : [])));
    await db.catalog_chunks.filter((c) => !names.has(c.name)).delete();
    await db.meta.put({ key: MANIFEST_KEY, value: manifest });
  });

  const lazy = (async () => {
    for (const chunk of manifest.chunks.filter((c) => c.lazy)) {
      try {
        const { catalog, row } = await loadChunk(db, f, baseUrl, manifest, chunk);
        if (row) await db.catalog_chunks.put(row);
        search.add(catalog);
        library.add(catalog);
        foods.add(catalog);
      } catch {
        // A lazy chunk is optional; it is retried on the next load.
      }
    }
  })();
  return {
    status: "ready",
    version: manifest.version,
    from: "network",
    search,
    library,
    foods,
    size: search.size,
    lazy,
  };
}

/** Whether an earlier download left a library on this device, whole or in part. */
export async function hasStoredCatalog(db: GritleafDB): Promise<boolean> {
  return (await db.meta.get(MANIFEST_KEY)) !== undefined;
}

/** Offline path: whatever verified chunks the device already has. */
async function loadFromDevice(db: GritleafDB): Promise<CatalogState | undefined> {
  const meta = await db.meta.get(MANIFEST_KEY);
  const parsed = ChunkedManifest.safeParse(meta?.value);
  if (!parsed.success) return undefined;
  const manifest = parsed.data;
  const catalogs: Catalog[] = [];
  for (const chunk of manifest.chunks) {
    const stored = await db.catalog_chunks.get(chunk.name);
    if (!stored || stored.version !== manifest.version || stored.checksum !== chunk.checksum) {
      if (chunk.lazy) continue; // not downloaded yet: fine
      return undefined;
    }
    catalogs.push(await verify(manifest, chunk.name, stored.body));
  }
  const { search, library, foods } = buildIndex(catalogs);
  return {
    status: "ready",
    version: manifest.version,
    from: "device",
    search,
    library,
    foods,
    size: search.size,
    lazy: Promise.resolve(),
  };
}

export async function loadCatalog(options: LoadCatalogOptions): Promise<CatalogState> {
  const { db, baseUrl = DEFAULT_CATALOG_BASE_URL } = options;
  const f = options.fetch ?? ((input, init) => fetch(input, init));
  let cause: string;
  try {
    return await loadFromNetwork(db, f, baseUrl);
  } catch (err) {
    console.error("Downloading the library failed", err);
    cause = (err as Error).message;
  }
  try {
    const stored = await loadFromDevice(db);
    if (stored) return stored;
  } catch {
    // Stored copy is broken too; report the download error below.
  }
  return {
    status: "error",
    message:
      "The library is not available offline yet. Connect to the internet and open this again.",
    cause,
  };
}
