import { sha256Hex } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { fetchUpstream, UpstreamError } from "./fetch.ts";

const respond = (body: string, status = 200): typeof fetch =>
  (() => Promise.resolve(new Response(body, { status }))) as typeof fetch;

describe("fetchUpstream", () => {
  it("returns parsed JSON when the checksum matches", async () => {
    const body = JSON.stringify([{ id: "x" }]);
    await expect(
      fetchUpstream({ fetchImpl: respond(body), expectedSha256: await sha256Hex(body) }),
    ).resolves.toEqual([{ id: "x" }]);
  });

  it("rejects a changed or tampered file", async () => {
    await expect(
      fetchUpstream({ fetchImpl: respond("[]"), expectedSha256: "0".repeat(64), attempts: 1 }),
    ).rejects.toThrow(/checksum mismatch/);
  });

  it("rejects HTTP errors", async () => {
    await expect(fetchUpstream({ fetchImpl: respond("nope", 404) })).rejects.toThrow(/HTTP 404/);
  });

  it("wraps network failures", async () => {
    const failing = (() => Promise.reject(new Error("ECONNRESET"))) as typeof fetch;
    const err = await fetchUpstream({ fetchImpl: failing, attempts: 1 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect((err as Error).message).toMatch(/download failed: .*ECONNRESET/);
    expect((err as Error).cause).toBeInstanceOf(Error);
  });

  it("rejects non-JSON content even with a matching checksum", async () => {
    await expect(
      fetchUpstream({ fetchImpl: respond("<html>"), expectedSha256: await sha256Hex("<html>") }),
    ).rejects.toThrow(/not JSON/);
  });

  it("passes a timeout signal to fetch", async () => {
    let signal: AbortSignal | undefined;
    const spy = ((_: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return Promise.resolve(new Response("[]"));
    }) as typeof fetch;
    await fetchUpstream({ fetchImpl: spy, expectedSha256: await sha256Hex("[]") });
    expect(signal).toBeInstanceOf(AbortSignal);
  });
});
