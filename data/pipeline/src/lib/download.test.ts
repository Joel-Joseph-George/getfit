import { sha256Hex } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { downloadVerified, UpstreamError } from "./download.ts";

type ResponseBody = ConstructorParameters<typeof Response>[0];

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
      attempts: 1,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect((err as Error).message).toMatch(/expected f{64}, got [0-9a-f]{64}/);
  });

  it("rejects HTTP errors", async () => {
    await expect(
      downloadVerified({ url: "u", sha256: "", fetchImpl: respond("", 503), attempts: 1 }),
    ).rejects.toThrow(/HTTP 503/);
  });

  it("retries by default, as CI imports run against flaky servers", async () => {
    let calls = 0;
    const fetchImpl = (() => {
      calls++;
      return Promise.resolve(new Response("", { status: 503 }));
    }) as typeof fetch;
    const sleeps: number[] = [];
    const sleep = async (ms: number) => void sleeps.push(ms);
    await expect(downloadVerified({ url: "u", sha256: "", fetchImpl, sleep })).rejects.toThrow(
      /HTTP 503/,
    );
    expect(calls).toBe(12);
    expect(sleeps.slice(0, 5)).toEqual([1000, 2000, 4000, 5000, 5000]);
  });

  it("retries flaky servers with exponential backoff until the checksum matches", async () => {
    const good = new TextEncoder().encode("good");
    const replies: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError("socket hang up")),
      () => Promise.resolve(new Response("", { status: 502 })),
      () => Promise.resolve(new Response("stale copy")),
      () => Promise.resolve(new Response(good as ResponseBody)),
    ];
    const fetchImpl = (() => replies.shift()!()) as typeof fetch;
    const sleeps: number[] = [];
    const out = await downloadVerified({
      url: "u",
      sha256: await sha256Hex(good),
      fetchImpl,
      attempts: 5,
      backoffMs: 10,
      sleep: (ms) => (sleeps.push(ms), Promise.resolve()),
    });
    expect(new TextDecoder().decode(out)).toBe("good");
    expect(sleeps).toEqual([10, 20, 40]);
  });

  it("gives up after the last attempt with the last error", async () => {
    const fetchImpl = (() => Promise.resolve(new Response("stale"))) as typeof fetch;
    const err = await downloadVerified({
      url: "u",
      sha256: "0".repeat(64),
      fetchImpl,
      attempts: 3,
      sleep: () => Promise.resolve(),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect((err as UpstreamError).retryable).toBe(true);
    expect((err as Error).message).toMatch(/checksum mismatch/);
  });

  it("does not retry client errors such as 404", async () => {
    let calls = 0;
    const fetchImpl = (() => {
      calls++;
      return Promise.resolve(new Response("", { status: 404 }));
    }) as typeof fetch;
    await expect(
      downloadVerified({
        url: "u",
        sha256: "",
        fetchImpl,
        attempts: 4,
        sleep: () => Promise.resolve(),
      }),
    ).rejects.toThrow(/HTTP 404/);
    expect(calls).toBe(1);
  });

  it("retries rate limiting (429)", async () => {
    const good = new TextEncoder().encode("ok");
    const replies = [new Response("", { status: 429 }), new Response(good as ResponseBody)];
    const fetchImpl = (() => Promise.resolve(replies.shift()!)) as typeof fetch;
    const out = await downloadVerified({
      url: "u",
      sha256: await sha256Hex(good),
      fetchImpl,
      attempts: 2,
      sleep: () => Promise.resolve(),
    });
    expect(out).toHaveLength(2);
  });

  it("waits with the real timer by default", async () => {
    const good = new TextEncoder().encode("ok");
    const replies = [new Response("", { status: 500 }), new Response(good as ResponseBody)];
    const fetchImpl = (() => Promise.resolve(replies.shift()!)) as typeof fetch;
    const out = await downloadVerified({
      url: "u",
      sha256: await sha256Hex(good),
      fetchImpl,
      attempts: 2,
      backoffMs: 1,
    });
    expect(out).toHaveLength(2);
  });
});
