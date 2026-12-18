import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import { validateFile } from "./validate-file.ts";

const dir = mkdtempSync(join(tmpdir(), "getfit-validate-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function write(name: string, content: string): string {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

describe("validateFile", () => {
  it("passes a valid catalog and prints a summary", async () => {
    const r = await validateFile(write("ok.json", JSON.stringify(sampleCatalog())));
    expect(r.exitCode).toBe(0);
    expect(r.lines.at(-1)).toMatch(
      /✔ .*ok\.json: 1 exercises, 3 foods, 1 recipes, 3 muscles, 1 sources — 0 warning/,
    );
  });

  it("prints warnings but still passes", async () => {
    const c = sampleCatalog();
    c.foods[0]!.per100g.kcal = 50;
    const r = await validateFile(write("warn.json", JSON.stringify(c)));
    expect(r.exitCode).toBe(0);
    expect(r.lines[0]).toMatch(/^warning foods\[food:test:rice-flour\]\.per100g\.kcal/);
  });

  it("fails with exit 1 and lists every error", async () => {
    const c = sampleCatalog();
    c.foods[0]!.source.source = "nope";
    c.exercises[0]!.primaryMuscles = ["muscle:glutes"];
    const r = await validateFile(write("bad.json", JSON.stringify(c)));
    expect(r.exitCode).toBe(1);
    expect(r.lines.filter((l) => l.startsWith("error "))).toHaveLength(2);
    expect(r.lines.at(-1)).toMatch(/✖ .*bad\.json: 2 error\(s\)/);
  });

  it("fails with exit 2 on invalid JSON", async () => {
    const r = await validateFile(write("broken.json", "{ nope"));
    expect(r.exitCode).toBe(2);
    expect(r.lines[0]).toMatch(/is not valid JSON/);
  });

  it("fails with exit 2 when the file is missing", async () => {
    const r = await validateFile(join(dir, "missing.json"));
    expect(r).toEqual({
      exitCode: 2,
      lines: [expect.stringMatching(/cannot read .*missing\.json: ENOENT/)],
    });
  });

  it("reports read errors that have no errno code", async () => {
    const r = await validateFile("x.json", () => Promise.reject(new Error("disk on fire")));
    expect(r).toEqual({ exitCode: 2, lines: ["cannot read x.json: disk on fire"] });
  });
});
