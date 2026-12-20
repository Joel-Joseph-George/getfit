/**
 * Bundle versioning. The committed manifest (data/catalog/manifest.json) is
 * the release record: when a build produces the same content checksum, the
 * version and date stay the same, so the build is reproducible; when the
 * content changes, the version goes up by one and the date is "now".
 */
import {
  ChunkedManifest,
  createChunkedBundle,
  type ChunkedBundle,
  type ChunkInput,
} from "@getfit/catalog";

/**
 * Builds the bundle, reusing the previous release's version and date when the
 * content is unchanged. `previous` is the committed manifest JSON, if any;
 * anything that isn't a valid manifest counts as "no previous release".
 */
export async function buildRelease(
  chunks: readonly ChunkInput[],
  previous: unknown,
  now: Date,
): Promise<{ bundle: ChunkedBundle; changed: boolean }> {
  const prev = ChunkedManifest.safeParse(previous);
  const draft = await createChunkedBundle(chunks, {
    version: prev.success ? prev.data.version : 1,
    createdAt: prev.success ? new Date(prev.data.createdAt) : now,
  });
  if (prev.success && prev.data.checksum === draft.manifest.checksum) {
    return { bundle: draft, changed: false };
  }
  if (!prev.success) return { bundle: draft, changed: true };
  const bundle = await createChunkedBundle(chunks, {
    version: prev.data.version + 1,
    createdAt: now,
  });
  return { bundle, changed: true };
}
