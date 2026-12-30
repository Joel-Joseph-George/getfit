import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sha256Hex } from "@getfit/catalog";
import { download, expectSha256, UpstreamError, type DownloadOptions } from "../../lib/download.ts";
import { filesInTarGz } from "../../lib/tar.ts";
import { ARCHIVE_URL, PHOTOS_SHA256 } from "./upstream.ts";

/**
 * Our own copy of the exercise photos (#37): downloaded once from the pinned commit, checked,
 * and made smaller. The site build puts them beside the app, so no photo comes from GitHub.
 */

/** Path below `exercises/` upstream ("Dips/0.jpg") → bytes. */
export type Photos = Map<string, Uint8Array>;

/** What an upstream photo is called in our copy. */
export const ourPhoto = (path: string) => path.replace(/\.jpe?g$/i, ".webp");

/** One checksum for all photos: the SHA-256 of `shasum -a 256` of every file, sorted by path. */
export async function photosDigest(photos: Photos): Promise<string> {
  const lines: string[] = [];
  for (const path of [...photos.keys()].sort())
    lines.push(`${await sha256Hex(photos.get(path)!)}  ${path}\n`);
  return sha256Hex(new TextEncoder().encode(lines.join("")));
}

/** The photos in a GitHub archive of the repository. */
export function photosInArchive(archive: Uint8Array): Photos {
  const photos: Photos = new Map();
  for (const { path, bytes } of filesInTarGz(archive)) {
    // The archive has everything in one folder, named after the commit.
    const photo = /^[^/]+\/exercises\/([\w-]+\/\d+\.jpg)$/.exec(path)?.[1];
    if (photo) photos.set(photo, bytes);
  }
  return photos;
}

export function fetchPhotos(
  options: Partial<Omit<DownloadOptions<Photos>, "read">> & { expectedSha256?: string } = {},
): Promise<Photos> {
  const { expectedSha256 = PHOTOS_SHA256, url = ARCHIVE_URL, ...rest } = options;
  return download({
    timeoutMs: 180_000, // 100 MB
    ...rest,
    url,
    read: async (archive) => {
      let photos: Photos;
      try {
        photos = photosInArchive(archive);
      } catch (err) {
        throw new UpstreamError(`${url}: ${(err as Error).message}`, true, { cause: err });
      }
      expectSha256(url, expectedSha256, await photosDigest(photos));
      return photos;
    },
  });
}

const DONE = ".done";

/** Whether `dir` has every photo of this set; an interrupted build doesn't count. */
export const hasPhotos = (dir: string, set: string): Promise<boolean> =>
  readFile(join(dir, DONE), "utf8").then(
    (done) => done === set,
    () => false,
  );

/**
 * Converts the photos and writes them to `dir`, replacing what's there.
 * @throws Error if the catalog names a photo that upstream doesn't have.
 */
export async function writePhotos({
  photos,
  wanted,
  dir,
  set,
  convert,
  parallel = 4,
}: {
  photos: Photos;
  /** The catalog's `images`. */
  wanted: readonly string[];
  dir: string;
  set: string;
  convert: (photo: Uint8Array) => Promise<Uint8Array>;
  parallel?: number;
}): Promise<{ files: number; bytes: number }> {
  const ours = new Map([...photos].map(([path, bytes]) => [ourPhoto(path), bytes]));
  const missing = wanted.filter((path) => !ours.has(path));
  if (missing.length > 0)
    throw new Error(`photos missing upstream: ${missing.length}, such as ${missing[0]}`);

  await rm(dir, { recursive: true, force: true });
  const queue = [...new Set(wanted)];
  const files = queue.length;
  let bytes = 0;
  const work = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      const photo = await convert(ours.get(path)!);
      const file = join(dir, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, photo);
      bytes += photo.length;
    }
  };
  await Promise.all(Array.from({ length: parallel }, work));
  await writeFile(join(dir, DONE), set);
  return { files, bytes };
}
