import { readdirSync } from "node:fs";
import { describe, expect, inject, it } from "vitest";

const api = inject("apiUrl");

describe("GET /health", () => {
  it("returns ok with the crate version and the latest migration", async () => {
    const res = await fetch(`${api}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      status: "ok",
      version: "0.1.0",
      schema: readdirSync(new URL("../migrations", import.meta.url))
        .sort()
        .at(-1),
    });
  });
});

describe("errors", () => {
  it("say the database isn't ready before the first migration, without details", () => {
    const { status, body } = inject("beforeMigrations");
    expect(status).toBe(503);
    expect(JSON.parse(body)).toEqual({
      error: { code: "database_unavailable", message: "The database isn't ready." },
    });
  });
  it("are JSON for an unknown address", async () => {
    const res = await fetch(`${api}/api/does-not-exist`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "not_found" } });
  });
  it("are JSON for a method the address doesn't take", async () => {
    const res = await fetch(`${api}/health`, { method: "POST", body: "{}" });
    expect(res.status).toBe(405);
    expect(await res.json()).toMatchObject({ error: { code: "method_not_allowed" } });
  });
});

it("every answer, errors too, has the common headers", async () => {
  for (const path of ["/health", "/api/does-not-exist", "/gone.js"]) {
    const res = await fetch(`${api}${path}`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    await res.arrayBuffer();
  }
});
