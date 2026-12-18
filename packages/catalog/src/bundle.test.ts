import { describe, expect, it } from "vitest";
import { canonicalJson, createBundle, readBundle, sha256Hex, type Bundle } from "./bundle.ts";
import { sampleCatalog } from "./fixtures.ts";
import { Catalog } from "./schema.ts";

const catalog = Catalog.parse(sampleCatalog());
const fixedDate = new Date("2026-12-18T00:00:00.000Z");
const make = () => createBundle(catalog, { version: 1, createdAt: fixedDate });

async function expectError(bundle: Bundle | { manifest: unknown; body: string }, kind: string) {
  const r = await readBundle(bundle.manifest, bundle.body);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.kind).toBe(kind);
  return r;
}

describe("sha256Hex", () => {
  it("matches the known digest of 'abc'", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("canonicalJson", () => {
  it("is independent of collection order and key order", () => {
    const reverseKeys = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(reverseKeys)
        : v !== null && typeof v === "object"
          ? Object.fromEntries(
              Object.entries(v)
                .reverse()
                .map(([k, x]) => [k, reverseKeys(x)]),
            )
          : v;
    const shuffled = reverseKeys(Catalog.parse(sampleCatalog())) as typeof catalog;
    shuffled.foods.reverse();
    shuffled.muscles.reverse();
    expect(Object.keys(shuffled.foods[0]!)[0]).not.toBe(Object.keys(catalog.foods[0]!)[0]);
    expect(canonicalJson(shuffled)).toBe(canonicalJson(catalog));
  });

  it("sorts collections by id", () => {
    const parsed = JSON.parse(canonicalJson(catalog)) as { foods: { id: string }[] };
    const ids = parsed.foods.map((f) => f.id);
    expect(ids).toEqual([...ids].sort());
  });
});

describe("createBundle", () => {
  it("writes a manifest with counts, size, checksum and file name", async () => {
    const { manifest, body } = await make();
    expect(manifest).toMatchObject({
      format: "getfit-catalog",
      schemaVersion: 1,
      version: 1,
      file: "catalog-v1.json",
      createdAt: "2026-12-18T00:00:00.000Z",
      counts: { sources: 1, muscles: 3, exercises: 1, foods: 4, recipes: 1 },
    });
    expect(manifest.bytes).toBe(new TextEncoder().encode(body).byteLength);
    expect(manifest.checksum).toBe(`sha256-${await sha256Hex(body)}`);
  });

  it("counts bytes, not characters (Malayalam names)", async () => {
    const { manifest, body } = await make();
    expect(body).toContain("പുട്ട്");
    expect(manifest.bytes).toBeGreaterThan(body.length);
  });

  it("is deterministic for the same input", async () => {
    expect((await make()).manifest.checksum).toBe((await make()).manifest.checksum);
  });

  it("defaults createdAt to now", async () => {
    const before = Date.now();
    const { manifest } = await createBundle(catalog, { version: 2 });
    expect(Date.parse(manifest.createdAt)).toBeGreaterThanOrEqual(before);
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects version %s", async (version) => {
    await expect(createBundle(catalog, { version })).rejects.toThrow(RangeError);
  });
});

describe("readBundle", () => {
  it("round-trips a valid bundle", async () => {
    const bundle = await make();
    const r = await readBundle(JSON.parse(JSON.stringify(bundle.manifest)), bundle.body);
    expect(r.ok).toBe(true);
    if (r.ok) expect(canonicalJson(r.catalog)).toBe(canonicalJson(catalog));
  });

  it("rejects a malformed manifest", async () => {
    const bundle = await make();
    const r = await expectError(
      { manifest: { ...bundle.manifest, checksum: "md5-x" }, body: bundle.body },
      "invalid-manifest",
    );
    if (!r.ok && r.error.kind === "invalid-manifest")
      expect(r.error.issues[0]!.path).toBe("checksum");
    await expectError({ manifest: null, body: bundle.body }, "invalid-manifest");
  });

  it("rejects an unsupported schema version", async () => {
    const bundle = await make();
    await expectError(
      { manifest: { ...bundle.manifest, schemaVersion: 2 }, body: bundle.body },
      "unsupported-schema",
    );
  });

  it("rejects a truncated download", async () => {
    const bundle = await make();
    await expectError(
      { manifest: bundle.manifest, body: bundle.body.slice(0, -10) },
      "size-mismatch",
    );
  });

  it("rejects tampered content of the same size", async () => {
    const bundle = await make();
    const tampered = bundle.body.replace('"kcal":366', '"kcal":999');
    expect(tampered.length).toBe(bundle.body.length);
    await expectError({ manifest: bundle.manifest, body: tampered }, "checksum-mismatch");
  });

  it("rejects bodies that are not JSON (even with a matching checksum)", async () => {
    const body = "not json";
    const bundle = await make();
    const manifest = {
      ...bundle.manifest,
      bytes: body.length,
      checksum: `sha256-${await sha256Hex(body)}`,
    };
    await expectError({ manifest, body }, "invalid-json");
  });

  it("rejects JSON that is not a valid catalog", async () => {
    const body = JSON.stringify({ schemaVersion: 1 });
    const bundle = await make();
    const manifest = {
      ...bundle.manifest,
      bytes: body.length,
      checksum: `sha256-${await sha256Hex(body)}`,
    };
    await expectError({ manifest, body }, "invalid-catalog");
  });
});
