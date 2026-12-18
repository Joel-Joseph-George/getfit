import { sha256Hex } from "@getfit/catalog";
import { describe, expect, it } from "vitest";

type ResponseBody = ConstructorParameters<typeof Response>[0];
import { downloadVerified, UpstreamError } from "./download.ts";

const respond = (body: string | Uint8Array, status = 200): typeof fetch =>
  (() => Promise.resolve(new Response(body as ResponseBody, { status }))) as typeof fetch;

describe("downloadVerified", () => {
  it("returns the bytes when the checksum matches (binary safe)", async () => {
    const bytes = new Uint8Array([0, 255, 1, 128]);
    const out = await downloadVerified({
      url: "u",
      sha256: await sha256Hex(bytes),
      fetchImpl: respond(bytes),
    });
    expect([...out]).toEqual([0, 255, 1, 128]);
  });

  it("rejects mismatched checksums with both hashes in the message", async () => {
    const err = await downloadVerified({
      url: "u",
      sha256: "f".repeat(64),
      fetchImpl: respond("x"),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect((err as Error).message).toMatch(/expected f{64}, got [0-9a-f]{64}/);
  });

  it("rejects HTTP errors", async () => {
    await expect(
      downloadVerified({ url: "u", sha256: "", fetchImpl: respond("", 503) }),
    ).rejects.toThrow(/HTTP 503/);
  });
});
