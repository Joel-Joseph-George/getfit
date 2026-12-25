import { sha256Hex } from "@getfit/catalog";

export class UpstreamError extends Error {
  override name = "UpstreamError";
  constructor(
    message: string,
    /** Worth trying again (network error, 5xx/429, wrong bytes from a flaky mirror). */
    readonly retryable = false,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export interface DownloadOptions {
  url: string;
  /** Expected SHA-256 (hex) of the downloaded bytes. */
  sha256: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Total attempts for retryable failures (default 5; 1 = no retry). */
  attempts?: number;
  /** Delay before retry n is `backoffMs * 2^(n-1)`. */
  backoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

async function attempt(url: string, sha256: string, fetchImpl: typeof fetch, timeoutMs: number) {
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new UpstreamError(`download failed: ${url}: ${(err as Error).message}`, true, {
      cause: err,
    });
  }
  if (!res.ok) {
    const retryable = res.status >= 500 || res.status === 429;
    throw new UpstreamError(`download failed: ${url}: HTTP ${res.status}`, retryable);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const actual = await sha256Hex(bytes);
  if (actual !== sha256) {
    // Some servers (USDA FDC) intermittently serve a stale/broken copy, so a mismatch is retryable;
    // the checksum still guarantees we never accept the wrong bytes.
    throw new UpstreamError(
      `checksum mismatch for ${url}: expected ${sha256}, got ${actual}`,
      true,
    );
  }
  return bytes;
}

/**
 * Downloads a pinned upstream file and verifies its SHA-256 before returning
 * the bytes, retrying transient failures. Every failure is an UpstreamError
 * with the URL in the message.
 */
export async function downloadVerified(options: DownloadOptions): Promise<Uint8Array> {
  const {
    url,
    sha256,
    fetchImpl = fetch,
    timeoutMs = 30_000,
    attempts = 5,
    backoffMs = 1_000,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = options;
  for (let n = 1; ; n++) {
    try {
      return await attempt(url, sha256, fetchImpl, timeoutMs);
    } catch (err) {
      if (!(err instanceof UpstreamError) || !err.retryable || n >= attempts) throw err;
      await sleep(backoffMs * 2 ** (n - 1));
    }
  }
}
