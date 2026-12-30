import { gzipSync } from "node:zlib";

const enc = new TextEncoder();

/** Builds a minimal ustar archive (enough for our reader). */
export function tar(
  entries: { name: string; body?: string; type?: string; prefix?: string; size?: string }[],
): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const e of entries) {
    const body = enc.encode(e.body ?? "");
    const h = new Uint8Array(512);
    h.set(enc.encode(e.name), 0);
    h.set(enc.encode(e.size ?? body.length.toString(8).padStart(11, "0")), 124);
    h.set(enc.encode(e.type ?? "0"), 156);
    if (e.prefix) h.set(enc.encode(e.prefix), 345);
    blocks.push(h);
    const padded = new Uint8Array(Math.ceil(body.length / 512) * 512);
    padded.set(body);
    blocks.push(padded);
  }
  blocks.push(new Uint8Array(1024));
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let o = 0;
  for (const b of blocks) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

export const gz = (t: Uint8Array) => new Uint8Array(gzipSync(t));
