import { gzipSync } from "node:zlib";
import { sha256Hex } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { fetchIfctCsv } from "./fetch.ts";

type ResponseBody = ConstructorParameters<typeof Response>[0];

function packageTgz(csv: string): Uint8Array {
  const enc = new TextEncoder();
  const body = enc.encode(csv);
  const header = new Uint8Array(512);
  header.set(enc.encode("package/index.csv"), 0);
  header.set(enc.encode(body.length.toString(8).padStart(11, "0")), 124);
  header.set(enc.encode("0"), 156);
  const tar = new Uint8Array(512 + Math.ceil(body.length / 512) * 512 + 1024);
  tar.set(header, 0);
  tar.set(body, 512);
  return new Uint8Array(gzipSync(tar));
}

describe("fetchIfctCsv", () => {
  it("downloads, verifies and extracts package/index.csv", async () => {
    const tgz = packageTgz("Food Code; code\nA001\n");
    const fetchImpl = (() => Promise.resolve(new Response(tgz as ResponseBody))) as typeof fetch;
    await expect(fetchIfctCsv({ fetchImpl, sha256: await sha256Hex(tgz), url: "u" })).resolves.toBe(
      "Food Code; code\nA001\n",
    );
  });

  it("refuses a tarball that doesn't match the pinned checksum", async () => {
    const fetchImpl = (() =>
      Promise.resolve(new Response(packageTgz("x") as ResponseBody))) as typeof fetch;
    await expect(fetchIfctCsv({ fetchImpl, attempts: 1 })).rejects.toThrow(/checksum mismatch/);
  });
});
