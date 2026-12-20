/**
 * Download-size budget for the catalog bundle on phones.
 *
 * Sizes are measured the way the files will be served: gzip at the default
 * level (what a CDN applies on the fly) and brotli at quality 11 (what we
 * pre-compress for upload). Raw size matters too: the phone must parse it.
 *
 * Budgets (see the PR for #17):
 * - core (needed before the app is usable offline): ≤ 400 KB gzip — about 2 s
 *   on a slow 3G link (1.6 Mbit/s) — and ≤ 2.5 MB raw, so JSON.parse stays
 *   well under 100 ms on a mid-range phone.
 * - world (lazy, fetched in the background after first use): ≤ 1 MB gzip.
 * Both leave room for #18 (~100 Kerala dishes, a few KB each).
 */
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export interface Sizes {
  raw: number;
  gzip: number;
  brotli: number;
}

const KB = 1000;

export const BUDGETS: Readonly<Record<string, Sizes>> = {
  core: { raw: 2_500 * KB, gzip: 400 * KB, brotli: 300 * KB },
  world: { raw: 8_000 * KB, gzip: 1_000 * KB, brotli: 700 * KB },
};

export function measure(text: string): Sizes {
  const bytes = Buffer.from(text, "utf8");
  return {
    raw: bytes.byteLength,
    gzip: gzipSync(bytes).byteLength,
    brotli: brotliCompressSync(bytes, {
      params: {
        [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: bytes.byteLength,
      },
    }).byteLength,
  };
}

/** Human-readable budget violations for one chunk; empty when within budget. */
export function checkBudget(chunk: string, sizes: Sizes): string[] {
  const budget = BUDGETS[chunk];
  if (!budget) return [`chunk "${chunk}" has no size budget`];
  return (["raw", "gzip", "brotli"] as const)
    .filter((k) => sizes[k] > budget[k])
    .map(
      (k) => `${chunk}: ${k} ${formatBytes(sizes[k])} is over the ${formatBytes(budget[k])} budget`,
    );
}

export function formatBytes(n: number): string {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)} MB` : `${(n / 1000).toFixed(1)} KB`;
}
