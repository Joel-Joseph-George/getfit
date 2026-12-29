/**
 * Chunked catalog bundle: the catalog split into a few self-contained files so
 * a phone downloads only what it needs first.
 *
 * - `catalog-v<N>.manifest.json` lists every chunk with its own checksum.
 * - `catalog-v<N>-<chunk>.json` is canonical JSON of one chunk. Every chunk is
 *   a complete, valid catalog on its own (it carries the sources it uses and
 *   any ingredients its recipes need), so it can be verified alone.
 * - `lazy: true` chunks are fetched after first use (e.g. world foods).
 *
 * `mergeCatalogs` joins loaded chunks back into one catalog; the same source or
 * muscle may appear in several chunks as long as the copies are identical.
 */
import { z } from "./zod.ts";
import { BUNDLE_FORMAT, canonicalJson, sha256Hex, type BundleError } from "./bundle.ts";
import { CATALOG_SCHEMA_VERSION, type Catalog } from "./schema.ts";
import { formatPath, validateCatalog, type Issue } from "./validate.ts";

const CHUNK_NAME = /^[a-z]+$/;

const Counts = z.strictObject({
  sources: z.number().int().nonnegative(),
  muscles: z.number().int().nonnegative(),
  exercises: z.number().int().nonnegative(),
  foods: z.number().int().nonnegative(),
  recipes: z.number().int().nonnegative(),
});

export const ChunkInfo = z.strictObject({
  name: z.string().regex(CHUNK_NAME),
  /** File name of the chunk body, relative to the manifest. */
  file: z.string().regex(/^catalog-v\d+-[a-z]+\.json$/),
  /** true = download after the app is usable (not needed for first use). */
  lazy: z.boolean(),
  checksum: z.string().regex(/^sha256-[0-9a-f]{64}$/),
  bytes: z.number().int().positive(),
  counts: Counts,
});
export type ChunkInfo = z.infer<typeof ChunkInfo>;

export const ChunkedManifest = z.strictObject({
  format: z.literal(`${BUNDLE_FORMAT}-chunks`),
  schemaVersion: z.number().int().positive(),
  /** Monotonic catalog release number; devices update when it increases. */
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  /** Hash of the whole content: SHA-256 over each chunk's `name:checksum` line. */
  checksum: z.string().regex(/^sha256-[0-9a-f]{64}$/),
  chunks: z.array(ChunkInfo).min(1),
});
export type ChunkedManifest = z.infer<typeof ChunkedManifest>;

export interface ChunkInput {
  name: string;
  lazy: boolean;
  catalog: Catalog;
}

export interface ChunkedBundle {
  manifest: ChunkedManifest;
  /** Canonical JSON text of each chunk, keyed by file name. */
  files: Record<string, string>;
}

const countsOf = (c: Catalog) => ({
  sources: c.sources.length,
  muscles: c.muscles.length,
  exercises: c.exercises.length,
  foods: c.foods.length,
  recipes: c.recipes.length,
});

/** Content hash of a set of chunks: independent of `version` and `createdAt`. */
export async function contentChecksum(
  chunks: readonly Pick<ChunkInfo, "name" | "checksum">[],
): Promise<string> {
  return `sha256-${await sha256Hex(chunks.map((c) => `${c.name}:${c.checksum}\n`).join(""))}`;
}

/**
 * Builds a chunked bundle from already-validated chunk catalogs.
 * @throws RangeError for a bad version, chunk name or duplicate chunk — programming errors.
 */
export async function createChunkedBundle(
  chunks: readonly ChunkInput[],
  options: { version: number; createdAt: Date },
): Promise<ChunkedBundle> {
  const { version } = options;
  if (!Number.isInteger(version) || version < 1) {
    throw new RangeError(`bundle version must be a positive integer, got ${version}`);
  }
  if (chunks.length === 0) throw new RangeError("a bundle needs at least one chunk");
  const names = new Set<string>();
  const files: Record<string, string> = {};
  const infos: ChunkInfo[] = [];
  for (const chunk of chunks) {
    if (!CHUNK_NAME.test(chunk.name) || names.has(chunk.name)) {
      throw new RangeError(`bad or duplicate chunk name "${chunk.name}"`);
    }
    names.add(chunk.name);
    const body = canonicalJson(chunk.catalog);
    const file = `catalog-v${version}-${chunk.name}.json`;
    files[file] = body;
    infos.push({
      name: chunk.name,
      file,
      lazy: chunk.lazy,
      checksum: `sha256-${await sha256Hex(body)}`,
      bytes: new TextEncoder().encode(body).byteLength,
      counts: countsOf(chunk.catalog),
    });
  }
  const manifest: ChunkedManifest = {
    format: `${BUNDLE_FORMAT}-chunks`,
    schemaVersion: CATALOG_SCHEMA_VERSION,
    version,
    createdAt: options.createdAt.toISOString(),
    checksum: await contentChecksum(infos),
    chunks: infos,
  };
  return { manifest, files };
}

export type ReadChunkError = BundleError | { kind: "unknown-chunk"; name: string };

export type ReadChunkResult =
  | { ok: true; manifest: ChunkedManifest; chunk: ChunkInfo; catalog: Catalog }
  | { ok: false; error: ReadChunkError };

/**
 * Verifies and parses one downloaded chunk. Checks, in order: manifest shape,
 * schema version, chunk name, byte size, checksum, JSON, catalog validity.
 * Never throws for bad input.
 */
export async function readChunk(
  manifestInput: unknown,
  name: string,
  body: string,
): Promise<ReadChunkResult> {
  const m = ChunkedManifest.safeParse(manifestInput);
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
  const chunk = manifest.chunks.find((c) => c.name === name);
  if (!chunk) return { ok: false, error: { kind: "unknown-chunk", name } };
  const bytes = new TextEncoder().encode(body).byteLength;
  if (bytes !== chunk.bytes) {
    return { ok: false, error: { kind: "size-mismatch", expected: chunk.bytes, actual: bytes } };
  }
  const actual = `sha256-${await sha256Hex(body)}`;
  if (actual !== chunk.checksum) {
    return { ok: false, error: { kind: "checksum-mismatch", expected: chunk.checksum, actual } };
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (err) {
    return { ok: false, error: { kind: "invalid-json", message: (err as Error).message } };
  }
  const result = validateCatalog(json);
  if (!result.ok) return { ok: false, error: { kind: "invalid-catalog", issues: result.errors } };
  return { ok: true, manifest, chunk, catalog: result.catalog };
}

export type MergeResult = { ok: true; catalog: Catalog } | { ok: false; errors: Issue[] };

/**
 * Joins catalogs (parts or chunks) into one. Sources and muscles may repeat
 * if every copy is identical; any other repeated id is an error. Rows keep
 * their order (first catalog first). Run `validateCatalog` on the result to
 * check cross-references.
 */
export function mergeCatalogs(catalogs: readonly Catalog[]): MergeResult {
  const errors: Issue[] = [];
  const shared = <T extends { id: string }>(collection: string, pick: (c: Catalog) => T[]) => {
    const seen = new Map<string, string>();
    const out: T[] = [];
    catalogs.forEach((c, i) => {
      for (const item of pick(c)) {
        const json = JSON.stringify(item);
        const prev = seen.get(item.id);
        if (prev === undefined) {
          seen.set(item.id, json);
          out.push(item);
        } else if (prev !== json) {
          errors.push({
            path: `[${i}].${collection}[${item.id}]`,
            message: `"${item.id}" differs from an earlier copy`,
          });
        }
      }
    });
    return out;
  };
  const unique = <T extends { id: string }>(collection: string, pick: (c: Catalog) => T[]) => {
    const seen = new Set<string>();
    const out: T[] = [];
    catalogs.forEach((c, i) => {
      for (const item of pick(c)) {
        if (seen.has(item.id)) {
          errors.push({
            path: `[${i}].${collection}[${item.id}]`,
            message: `duplicate id "${item.id}"`,
          });
        } else {
          seen.add(item.id);
          out.push(item);
        }
      }
    });
    return out;
  };
  const catalog: Catalog = {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    sources: shared("sources", (c) => c.sources),
    muscles: shared("muscles", (c) => c.muscles),
    exercises: unique("exercises", (c) => c.exercises),
    foods: unique("foods", (c) => c.foods),
    recipes: unique("recipes", (c) => c.recipes),
  };
  return errors.length > 0 ? { ok: false, errors } : { ok: true, catalog };
}
