import { downloadVerified, UpstreamError } from "../../lib/download.ts";
import { DATA_SHA256, DATA_URL } from "./upstream.ts";

export { UpstreamError };

/**
 * Downloads the pinned upstream file, verifies its SHA-256 and parses it.
 * Options are injectable for tests.
 */
export async function fetchUpstream(
  options: {
    fetchImpl?: typeof fetch;
    url?: string;
    expectedSha256?: string;
    timeoutMs?: number;
    attempts?: number;
  } = {},
): Promise<unknown> {
  const bytes = await downloadVerified({
    url: options.url ?? DATA_URL,
    sha256: options.expectedSha256 ?? DATA_SHA256,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.attempts ? { attempts: options.attempts } : {}),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
  });
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (err) {
    throw new UpstreamError(`upstream file is not JSON: ${(err as Error).message}`, false, {
      cause: err,
    });
  }
}
