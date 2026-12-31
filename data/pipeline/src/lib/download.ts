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

/** The wait between tries stops growing here. */
const MAX_BACKOFF_MS = 5_000;

export interface DownloadOptions<T> {
  url: string;
  /**
   * Checks the downloaded bytes and returns what's wanted from them. Throws a retryable
   * UpstreamError for wrong bytes: some servers now and then serve a broken copy.
   */
  read: (bytes: Uint8Array) => Promise<T>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /**
   * Total attempts for retryable failures (default 12; 1 = no retry). That many, because
   * more than half of USDA's servers can still have last month's copy of a file, and
   * which one answers is chance.
   */
  attempts?: number;
  /** Delay before retry n is `backoffMs * 2^(n-1)`, up to 5 s. */
  backoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

async function attempt(url: string, fetchImpl: typeof fetch, timeoutMs: number) {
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
  try {
    return new Uint8Array(await res.arrayBuffer());
  } catch (err) {
    throw new UpstreamError(`download cut off: ${url}: ${(err as Error).message}`, true, {
      cause: err,
    });
  }
}

/** Throws the retryable error for bytes that aren't the pinned ones. */
export function expectSha256(url: string, expected: string, actual: string): void {
  if (actual !== expected)
    throw new UpstreamError(
      `checksum mismatch for ${url}: expected ${expected}, got ${actual}`,
      true,
    );
}

/** Downloads and checks a pinned upstream file, retrying transient failures. */
export async function download<T>(options: DownloadOptions<T>): Promise<T> {
  const {
    url,
    read,
    fetchImpl = fetch,
    timeoutMs = 30_000,
    attempts = 12,
    backoffMs = 1_000,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = options;
  for (let n = 1; ; n++) {
    try {
      return await read(await attempt(url, fetchImpl, timeoutMs));
    } catch (err) {
      if (!(err instanceof UpstreamError) || !err.retryable || n >= attempts) throw err;
      await sleep(Math.min(backoffMs * 2 ** (n - 1), MAX_BACKOFF_MS));
    }
  }
}

/**
 * Downloads a pinned upstream file and verifies its SHA-256 before returning
 * the bytes. Every failure is an UpstreamError with the URL in the message.
 */
export function downloadVerified({
  sha256,
  ...options
}: Omit<DownloadOptions<Uint8Array>, "read"> & {
  /** Expected SHA-256 (hex) of the downloaded bytes. */
  sha256: string;
}): Promise<Uint8Array> {
  return download({
    ...options,
    read: async (bytes) => {
      expectSha256(options.url, sha256, await sha256Hex(bytes));
      return bytes;
    },
  });
}
