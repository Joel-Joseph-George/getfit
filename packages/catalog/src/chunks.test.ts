import { describe, expect, it } from "vitest";
import { sha256Hex } from "./bundle.ts";
import {
  contentChecksum,
  createChunkedBundle,
  mergeCatalogs,
  readChunk,
  type ChunkInput,
  type ChunkedBundle,
} from "./chunks.ts";
import { sampleCatalog } from "./fixtures.ts";
import { Catalog } from "./schema.ts";

const full = Catalog.parse(sampleCatalog());
const createdAt = new Date("2026-12-20T00:00:00.000Z");

// "core" keeps everything except water; "extra" holds water with its own copy of the source.
const water = full.foods.find((f) => f.id === "food:test:water")!;
const core: Catalog = {
  ...full,
  foods: full.foods.filter((f) => f !== water),
  recipes: [],
};
core.foods = core.foods.filter((f) => f.id !== "food:test:puttu");
const extra: Catalog = { ...full, muscles: [], exercises: [], foods: [water], recipes: [] };
const chunks: ChunkInput[] = [
  { name: "core", lazy: false, catalog: core },
  { name: "extra", lazy: true, catalog: extra },
];
const make = (version = 1) => createChunkedBundle(chunks, { version, createdAt });

describe("createChunkedBundle", () => {
  it("lists every chunk with its file, size, checksum and counts", async () => {
    const { manifest, files } = await make(3);
    expect(manifest).toMatchObject({
      format: "getfit-catalog-chunks",
      schemaVersion: 1,
      version: 3,
      createdAt: "2026-12-20T00:00:00.000Z",
    });
    expect(manifest.chunks.map((c) => [c.name, c.file, c.lazy])).toEqual([
      ["core", "catalog-v3-core.json", false],
      ["extra", "catalog-v3-extra.json", true],
    ]);
    expect(manifest.chunks[1]!.counts).toEqual({
      sources: 1,
      muscles: 0,
      exercises: 0,
      foods: 1,
      recipes: 0,
    });
    const body = files["catalog-v3-extra.json"]!;
    expect(manifest.chunks[1]!.bytes).toBe(new TextEncoder().encode(body).byteLength);
    expect(manifest.chunks[1]!.checksum).toBe(`sha256-${await sha256Hex(body)}`);
  });

  it("gives the same content checksum whatever the version or date", async () => {
    const a = await make(1);
    const b = await createChunkedBundle(chunks, { version: 7, createdAt: new Date() });
    expect(b.manifest.checksum).toBe(a.manifest.checksum);
    expect(a.manifest.checksum).toBe(await contentChecksum(a.manifest.chunks));
  });

  it("changes the content checksum when any chunk changes", async () => {
    const a = await make();
    const changed = await createChunkedBundle(
      [
        chunks[0]!,
        { ...chunks[1]!, catalog: { ...extra, foods: [{ ...water, name: "Tap water" }] } },
      ],
      { version: 1, createdAt },
    );
    expect(changed.manifest.checksum).not.toBe(a.manifest.checksum);
  });

  it.each([0, 1.5, -1])("rejects version %s", async (version) => {
    await expect(make(version)).rejects.toThrow(RangeError);
  });

  it("rejects bad, duplicate or missing chunks", async () => {
    const opts = { version: 1, createdAt };
    await expect(createChunkedBundle([], opts)).rejects.toThrow(/at least one/);
    await expect(createChunkedBundle([{ ...chunks[0]!, name: "Core-1" }], opts)).rejects.toThrow(
      /chunk name/,
    );
    await expect(createChunkedBundle([chunks[0]!, chunks[0]!], opts)).rejects.toThrow(/duplicate/);
  });
});

describe("readChunk", () => {
  const body = (b: ChunkedBundle, name: string) =>
    b.files[b.manifest.chunks.find((c) => c.name === name)!.file]!;

  it("verifies and parses each chunk on its own", async () => {
    const b = await make();
    for (const name of ["core", "extra"]) {
      const r = await readChunk(b.manifest, name, body(b, name));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.chunk.name).toBe(name);
    }
  });

  it("rejects a malformed manifest", async () => {
    const r = await readChunk({ format: "nope" }, "core", "{}");
    expect(r.ok ? undefined : r.error.kind).toBe("invalid-manifest");
  });

  it("rejects an unsupported schema version", async () => {
    const b = await make();
    const r = await readChunk({ ...b.manifest, schemaVersion: 99 }, "core", body(b, "core"));
    expect(r.ok ? undefined : r.error).toEqual({ kind: "unsupported-schema", schemaVersion: 99 });
  });

  it("rejects an unknown chunk", async () => {
    const b = await make();
    const r = await readChunk(b.manifest, "world", body(b, "core"));
    expect(r.ok ? undefined : r.error).toEqual({ kind: "unknown-chunk", name: "world" });
  });

  it("rejects a truncated or altered body", async () => {
    const b = await make();
    const good = body(b, "core");
    const short = await readChunk(b.manifest, "core", good.slice(1));
    expect(short.ok ? undefined : short.error.kind).toBe("size-mismatch");
    const altered = await readChunk(b.manifest, "core", good.replace("Rice", "Ricx"));
    expect(altered.ok ? undefined : altered.error.kind).toBe("checksum-mismatch");
  });

  // A manifest whose checksum matches a bad body: only JSON/catalog checks can catch it.
  const forged = async (text: string) => {
    const b = await make();
    const chunk = {
      ...b.manifest.chunks[0]!,
      bytes: new TextEncoder().encode(text).byteLength,
      checksum: `sha256-${await sha256Hex(text)}`,
    };
    return readChunk({ ...b.manifest, chunks: [chunk] }, "core", text);
  };

  it("rejects a body that is not JSON", async () => {
    const r = await forged("{not json");
    expect(r.ok ? undefined : r.error.kind).toBe("invalid-json");
  });

  it("rejects a body that is not a valid catalog", async () => {
    const r = await forged(JSON.stringify({ ...core, foods: [...core.foods, core.foods[0]] }));
    expect(r.ok ? undefined : r.error.kind).toBe("invalid-catalog");
  });
});

describe("mergeCatalogs", () => {
  it("joins chunks back into the full catalog, keeping one copy of shared sources", () => {
    const puttu = full.foods.find((f) => f.id === "food:test:puttu")!;
    const withRecipe: Catalog = {
      ...extra,
      foods: [puttu],
      recipes: full.recipes,
    };
    const r = mergeCatalogs([core, extra, withRecipe]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.catalog.sources).toEqual(full.sources);
    expect(r.catalog.muscles).toEqual(full.muscles);
    expect(r.catalog.foods.map((f) => f.id).sort()).toEqual(full.foods.map((f) => f.id).sort());
    expect(r.catalog.recipes).toEqual(full.recipes);
  });

  it("reports a source that differs between catalogs", () => {
    const other = { ...extra, sources: [{ ...extra.sources[0]!, name: "Changed" }] };
    const r = mergeCatalogs([core, other]);
    expect(r.ok ? [] : r.errors).toEqual([
      { path: "[1].sources[test-data]", message: '"test-data" differs from an earlier copy' },
    ]);
  });

  it("reports a food, exercise or recipe defined twice", () => {
    const r = mergeCatalogs([full, full]);
    expect(r.ok ? [] : r.errors.map((e) => e.path)).toEqual([
      "[1].exercises[ex:barbell-bench-press]",
      ...full.foods.map((f) => `[1].foods[${f.id}]`),
      "[1].recipes[recipe:puttu]",
    ]);
  });
});
