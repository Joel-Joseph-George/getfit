import { gunzipSync } from "node:zlib";

const BLOCK = 512;
const decoder = new TextDecoder();

const field = (block: Uint8Array, start: number, length: number): string =>
  decoder.decode(block.subarray(start, start + length)).replace(/\0.*$/s, "");

/**
 * Every regular file in a .tar.gz (ustar), in order. Minimal on purpose: no external tools.
 * The bytes are a view of the unpacked archive, so copy them to keep only a few.
 * @throws Error if the archive is malformed.
 */
export function* filesInTarGz(
  archive: Uint8Array,
): Generator<{ path: string; bytes: Uint8Array }, void> {
  let tar: Uint8Array;
  try {
    tar = new Uint8Array(gunzipSync(archive));
  } catch (err) {
    throw new Error(`not a gzip archive: ${(err as Error).message}`, { cause: err });
  }
  let offset = 0;
  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((b) => b === 0)) break; // end-of-archive marker
    const name = field(header, 0, 100);
    const prefix = field(header, 345, 155);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const sizeText = field(header, 124, 12).trim();
    const size = Number.parseInt(sizeText || "0", 8);
    if (!Number.isFinite(size) || size < 0) throw new Error(`corrupt tar header for "${fullName}"`);
    const type = field(header, 156, 1) || "0";
    const dataStart = offset + BLOCK;
    if (dataStart + size > tar.length) throw new Error(`truncated tar entry "${fullName}"`);
    if (type === "0") yield { path: fullName, bytes: tar.subarray(dataStart, dataStart + size) };
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK;
  }
}

/**
 * Returns one file's bytes from a .tar.gz, e.g. an npm package tarball.
 * @throws Error if the archive is malformed or the file is missing.
 */
export function extractFromTarGz(archive: Uint8Array, path: string): Uint8Array {
  for (const file of filesInTarGz(archive)) if (file.path === path) return file.bytes.slice();
  throw new Error(`"${path}" not found in archive`);
}
