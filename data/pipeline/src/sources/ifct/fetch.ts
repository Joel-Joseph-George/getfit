import { downloadVerified } from "../../lib/download.ts";
import { extractFromTarGz } from "../../lib/tar.ts";
import { CSV_PATH, TARBALL_SHA256, TARBALL_URL } from "./upstream.ts";

/**
 * Downloads the pinned MIT tarball, verifies it, and returns the CSV text.
 * Options are injectable for tests.
 */
export async function fetchIfctCsv(
  options: { fetchImpl?: typeof fetch; sha256?: string; url?: string; attempts?: number } = {},
): Promise<string> {
  const tgz = await downloadVerified({
    url: options.url ?? TARBALL_URL,
    sha256: options.sha256 ?? TARBALL_SHA256,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.attempts ? { attempts: options.attempts } : {}),
  });
  return new TextDecoder().decode(extractFromTarGz(tgz, CSV_PATH));
}
