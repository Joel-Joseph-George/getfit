/**
 * Catalog bundle: how the catalog is shipped to devices.
 *
 * - `catalog-v<N>.json` — canonical JSON of the catalog (collections sorted by
 *   id, object keys sorted) so the same content always hashes the same.
 * - `manifest.json` — small file the app polls to learn whether a newer
 *   catalog exists, with a SHA-256 checksum to verify the download.
 *
 * Uses Web Crypto (`crypto.subtle`) so it runs in Node 22+, browsers and Workers.
 */
import { z } from "./zod.ts";
import { CATALOG_SCHEMA_VERSION, type Catalog } from "./schema.ts";
import { formatPath, validateCatalog, type Issue } from "./validate.ts";

export const BUNDLE_FORMAT = "getfit-catalog";

export const Manifest = z.strictObject({
  format: z.literal(BUNDLE_FORMAT),
  schemaVersion: z.number().int().positive(),
  /** Monotonic catalog release number; devices update when it increases. */
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  /** File name of the bundle body, relative to the manifest. */
  file: z.string().regex(/^catalog-v\d+\.json$/),
  checksum: z.string().regex(/^sha256-[0-9a-f]{64}$/),
  bytes: z.number().int().positive(),
  counts: z.strictObject({
    sources: z.number().int().nonnegative(),
    muscles: z.number().int().nonnegative(),
    exercises: z.number().int().nonnegative(),
    foods: z.number().int().nonnegative(),
    recipes: z.number().int().nonnegative(),
  }),
});
export type Manifest = z.infer<typeof Manifest>;

export interface Bundle {
  manifest: Manifest;
  /** Canonical JSON text of the catalog. */
  body: string;
}

export type BundleError =
  | { kind: "invalid-manifest"; issues: Issue[] }
  | { kind: "unsupported-schema"; schemaVersion: number }
  | { kind: "size-mismatch"; expected: number; actual: number }
  | { kind: "checksum-mismatch"; expected: string; actual: string }
  | { kind: "invalid-json"; message: string }
  | { kind: "invalid-catalog"; issues: Issue[] };

export type ReadBundleResult =
  { ok: true; manifest: Manifest; catalog: Catalog } | { ok: false; error: BundleError };

/** Recursively sorts object keys so serialisation is deterministic. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Deterministic JSON for a catalog: same content → same bytes → same checksum. */
export function canonicalJson(catalog: Catalog): string {
  const ordered: Catalog = {
    ...catalog,
    sources: [...catalog.sources].sort(byId),
    muscles: [...catalog.muscles].sort(byId),
    exercises: [...catalog.exercises].sort(byId),
    foods: [...catalog.foods].sort(byId),
    recipes: [...catalog.recipes].sort(byId),
  };
  return JSON.stringify(sortKeys(ordered));
}

/** Hex SHA-256 of a string (UTF-8) or raw bytes. */
export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Builds a bundle from an already-validated catalog.
 * @throws RangeError if `version` is not a positive integer — a programming error.
 */
export async function createBundle(
  catalog: Catalog,
  options: { version: number; createdAt?: Date },
): Promise<Bundle> {
  if (!Number.isInteger(options.version) || options.version < 1) {
    throw new RangeError(`bundle version must be a positive integer, got ${options.version}`);
  }
  const body = canonicalJson(catalog);
  const manifest: Manifest = {
    format: BUNDLE_FORMAT,
    schemaVersion: catalog.schemaVersion,
    version: options.version,
    createdAt: (options.createdAt ?? new Date()).toISOString(),
    file: `catalog-v${options.version}.json`,
    checksum: `sha256-${await sha256Hex(body)}`,
    bytes: new TextEncoder().encode(body).byteLength,
    counts: {
      sources: catalog.sources.length,
      muscles: catalog.muscles.length,
      exercises: catalog.exercises.length,
      foods: catalog.foods.length,
      recipes: catalog.recipes.length,
    },
  };
  return { manifest, body };
}

/**
 * Verifies and parses a downloaded bundle. Checks, in order: manifest shape,
 * schema version support, byte size, checksum, JSON, catalog validity.
 * Never throws for bad input.
 */
export async function readBundle(manifestInput: unknown, body: string): Promise<ReadBundleResult> {
  const m = Manifest.safeParse(manifestInput);
  if (!m.success) {
    return {
      ok: false,
      error: {
        kind: "invalid-manifest",
        issues: m.error.issues.map((i) => ({ path: formatPath(i.path), message: i.message })),
      },
    };
  }
  const manifest = m.data;
  if (manifest.schemaVersion !== CATALOG_SCHEMA_VERSION) {
    return {
      ok: false,
      error: { kind: "unsupported-schema", schemaVersion: manifest.schemaVersion },
    };
  }
  const bytes = new TextEncoder().encode(body).byteLength;
  if (bytes !== manifest.bytes) {
    return { ok: false, error: { kind: "size-mismatch", expected: manifest.bytes, actual: bytes } };
  }
  const actual = `sha256-${await sha256Hex(body)}`;
  if (actual !== manifest.checksum) {
    return { ok: false, error: { kind: "checksum-mismatch", expected: manifest.checksum, actual } };
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (err) {
    return { ok: false, error: { kind: "invalid-json", message: (err as Error).message } };
  }
  const result = validateCatalog(json);
  if (!result.ok) return { ok: false, error: { kind: "invalid-catalog", issues: result.errors } };
  return { ok: true, manifest, catalog: result.catalog };
}
