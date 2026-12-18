import { describe, expect, inject, it } from "vitest";

const api = inject("apiUrl");

describe("GET /health", () => {
  it("returns ok with the crate version", async () => {
    const res = await fetch(`${api}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ status: "ok", version: "0.1.0" });
  });
});

describe("unknown routes", () => {
  it("return 404", async () => {
    const res = await fetch(`${api}/does-not-exist`);
    expect(res.status).toBe(404);
    await res.arrayBuffer();
  });
});
