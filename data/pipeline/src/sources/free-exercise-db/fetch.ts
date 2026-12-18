import { sha256Hex } from "@getfit/catalog";
import { DATA_SHA256, DATA_URL } from "./upstream.ts";

export class UpstreamError extends Error {
  override name = "UpstreamError";
}

/**
 * Downloads the pinned upstream file and verifies its SHA-256.
 * `fetchImpl` and `expectedSha256` are injectable for tests.
 */
export async function fetchUpstream(
  options: {
    fetchImpl?: typeof fetch;
    url?: string;
    expectedSha256?: string;
    timeoutMs?: number;
  } = {},
): Promise<unknown> {
  const {
    fetchImpl = fetch,
    url = DATA_URL,
    expectedSha256 = DATA_SHA256,
    timeoutMs = 30_000,
  } = options;
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new UpstreamError(`download failed: ${url}: ${(err as Error).message}`, { cause: err });
  }
  if (!res.ok) throw new UpstreamError(`download failed: ${url}: HTTP ${res.status}`);
  const text = await res.text();
  const actual = await sha256Hex(text);
  if (actual !== expectedSha256) {
    throw new UpstreamError(
      `checksum mismatch for ${url}: expected ${expectedSha256}, got ${actual}`,
    );
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new UpstreamError(`upstream file is not JSON: ${(err as Error).message}`, { cause: err });
  }
}
