import { sha256Hex } from "@getfit/catalog";

export class UpstreamError extends Error {
  override name = "UpstreamError";
}

export interface DownloadOptions {
  url: string;
  /** Expected SHA-256 (hex) of the downloaded bytes. */
  sha256: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Downloads a pinned upstream file and verifies its SHA-256 before returning
 * the bytes. Every failure is an UpstreamError with the URL in the message.
 */
export async function downloadVerified(options: DownloadOptions): Promise<Uint8Array> {
  const { url, sha256, fetchImpl = fetch, timeoutMs = 30_000 } = options;
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new UpstreamError(`download failed: ${url}: ${(err as Error).message}`, { cause: err });
  }
  if (!res.ok) throw new UpstreamError(`download failed: ${url}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const actual = await sha256Hex(bytes);
  if (actual !== sha256) {
    throw new UpstreamError(`checksum mismatch for ${url}: expected ${sha256}, got ${actual}`);
  }
  return bytes;
}
