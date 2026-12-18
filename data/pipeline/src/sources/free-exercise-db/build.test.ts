import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildExercisesPart, CatalogPartError } from "./build.ts";

const sample: unknown = JSON.parse(
  readFileSync(
    new URL("../../../test/fixtures/free-exercise-db-sample.json", import.meta.url),
    "utf8",
  ),
);

describe("buildExercisesPart", () => {
  it("produces deterministic, pretty JSON ending in a newline", () => {
    const a = buildExercisesPart(sample);
    const b = buildExercisesPart([...(sample as unknown[])].reverse());
    expect(a.text).toBe(b.text);
    expect(a.text.endsWith("}\n")).toBe(true);
    expect(a.text).toContain('\n  "exercises": [');
  });

  it("throws CatalogPartError listing every validation error", () => {
    const failing = () => ({
      ok: false as const,
      errors: [{ path: "exercises[0]", message: "bad" }],
      warnings: [],
    });
    const err = (() => {
      try {
        buildExercisesPart(sample, failing);
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(CatalogPartError);
    expect((err as CatalogPartError).errors).toHaveLength(1);
    expect((err as Error).message).toMatch(/exercises\[0\]: bad/);
  });
});
