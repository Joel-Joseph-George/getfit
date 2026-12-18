import { unzipSync } from "fflate";

/**
 * Extracts named files from a zip archive, matching on the file's base name
 * (USDA zips wrap everything in a dated folder). Returns UTF-8 text.
 * @throws Error when the archive is unreadable or a file is missing.
 */
export function readZipTexts(archive: Uint8Array, names: readonly string[]): Map<string, string> {
  const wanted = new Set(names);
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(archive, { filter: (f) => wanted.has(f.name.split("/").pop() ?? "") });
  } catch (err) {
    throw new Error(`not a readable zip archive: ${(err as Error).message}`, { cause: err });
  }
  const out = new Map<string, string>();
  for (const [path, bytes] of Object.entries(entries)) {
    out.set(path.split("/").pop()!, new TextDecoder().decode(bytes));
  }
  const missing = names.filter((n) => !out.has(n));
  if (missing.length > 0) throw new Error(`zip is missing: ${missing.join(", ")}`);
  return out;
}
