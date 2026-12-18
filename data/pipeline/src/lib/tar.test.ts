import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { extractFromTarGz } from "./tar.ts";

const enc = new TextEncoder();

/** Builds a minimal ustar archive (enough for our reader). */
function tar(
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
const gz = (t: Uint8Array) => new Uint8Array(gzipSync(t));
const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe("extractFromTarGz", () => {
  it("extracts a file after other entries and directories", () => {
    const archive = gz(
      tar([
        { name: "package/", type: "5" },
        { name: "package/README.md", body: "x".repeat(700) },
        { name: "package/index.csv", body: "a,b\n1,2\n" },
      ]),
    );
    expect(text(extractFromTarGz(archive, "package/index.csv"))).toBe("a,b\n1,2\n");
  });

  it("joins the ustar prefix field", () => {
    const archive = gz(tar([{ prefix: "very/long", name: "path.txt", body: "ok" }]));
    expect(text(extractFromTarGz(archive, "very/long/path.txt"))).toBe("ok");
  });

  it("handles empty files", () => {
    expect(extractFromTarGz(gz(tar([{ name: "empty" }])), "empty")).toHaveLength(0);
  });

  it("reports a missing file", () => {
    expect(() => extractFromTarGz(gz(tar([{ name: "a", body: "1" }])), "b")).toThrow(
      /"b" not found/,
    );
  });

  it("rejects non-gzip input", () => {
    expect(() => extractFromTarGz(enc.encode("plain text"), "x")).toThrow(/not a gzip archive/);
  });

  it("rejects a truncated entry", () => {
    const t = tar([{ name: "big", body: "y".repeat(600) }]);
    expect(() => extractFromTarGz(gz(t.subarray(0, 700)), "big")).toThrow(
      /truncated tar entry "big"/,
    );
  });

  it("rejects a corrupt size field", () => {
    expect(() => extractFromTarGz(gz(tar([{ name: "bad", size: "zzzzzzzzzzz" }])), "bad")).toThrow(
      /corrupt tar header/,
    );
  });
});
