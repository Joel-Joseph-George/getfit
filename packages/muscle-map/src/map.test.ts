// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  defaultName,
  drawnMuscles,
  heatLevel,
  levelOf,
  shapes,
  unknownMuscles,
  viewBox,
  viewsFor,
} from "./map.ts";

interface CatalogMuscle {
  id: string;
  views: ("front" | "back")[];
}

// The muscle list the app ships (generated catalog part).
const catalogMuscles = (
  JSON.parse(
    readFileSync(new URL("../../../data/catalog/parts/exercises.json", import.meta.url), "utf8"),
  ) as { muscles: CatalogMuscle[] }
).muscles;

describe("drawing covers the catalog", () => {
  it("draws every catalog muscle in every view the catalog lists for it", () => {
    const missing = catalogMuscles.flatMap((m) =>
      m.views.filter((v) => !drawnMuscles(v).has(m.id)).map((v) => `${m.id} (${v})`),
    );
    expect(missing).toEqual([]);
  });

  it("draws only catalog muscles", () => {
    const ids = new Set(catalogMuscles.map((m) => m.id));
    const extra = [...drawnMuscles("front"), ...drawnMuscles("back")].filter((m) => !ids.has(m));
    expect(extra).toEqual([]);
  });

  it("lists each view the catalog shows a muscle in", () => {
    for (const m of catalogMuscles) {
      expect(viewsFor([m.id]).sort(), m.id).toEqual([...m.views].sort());
    }
  });

  it("has a viewBox and real path data for both views", () => {
    for (const v of ["front", "back"] as const) {
      expect(viewBox(v)).toMatch(/^\d+ \d+ \d+ \d+$/);
      expect(shapes(v).length).toBeGreaterThan(50);
      for (const s of shapes(v)) expect(s.d).toMatch(/^M/);
    }
  });

  it("splits the upper back into lats and middle back, and the glutes into glutes and abductors", () => {
    const count = (id: string) => shapes("back").filter((s) => s.muscle === id).length;
    expect([count("muscle:lats"), count("muscle:middle-back")]).toEqual([2, 4]);
    expect([count("muscle:glutes"), count("muscle:abductors")]).toEqual([2, 2]);
  });
});

describe("viewsFor", () => {
  it("returns front first, and nothing for an empty or unknown list", () => {
    expect(viewsFor(["muscle:hamstrings", "muscle:chest"])).toEqual(["front", "back"]);
    expect(viewsFor(["muscle:lats"])).toEqual(["back"]);
    expect(viewsFor([])).toEqual([]);
    expect(viewsFor(["muscle:nope"])).toEqual([]);
  });
});

describe("unknownMuscles", () => {
  it("reports ids the drawing can't show, once each", () => {
    expect(unknownMuscles(["muscle:chest", "muscle:pecs", "muscle:pecs"])).toEqual(["muscle:pecs"]);
    expect(unknownMuscles([])).toEqual([]);
  });
});

describe("levelOf", () => {
  const p = new Set(["muscle:chest"]);
  const s = new Set(["muscle:triceps", "muscle:chest"]);
  it("prefers primary, then secondary, and ignores outline shapes", () => {
    expect(levelOf("muscle:chest", p, s)).toBe("primary");
    expect(levelOf("muscle:triceps", p, s)).toBe("secondary");
    expect(levelOf("muscle:calves", p, s)).toBe("none");
    expect(levelOf(null, p, s)).toBe("none");
  });
});

describe("heatLevel", () => {
  it.each([
    [0, 10, 0],
    [0.1, 10, 1],
    [2.5, 10, 1],
    [2.6, 10, 2],
    [5, 10, 2],
    [7.5, 10, 3],
    [9, 10, 4],
    [10, 10, 4],
    [20, 10, 4],
  ])("%d of %d → %d", (value, max, level) => {
    expect(heatLevel(value, max)).toBe(level);
  });

  it("treats bad input as not worked", () => {
    expect(heatLevel(-1, 10)).toBe(0);
    expect(heatLevel(5, 0)).toBe(0);
    expect(heatLevel(Number.NaN, 10)).toBe(0);
    expect(heatLevel(5, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("defaultName", () => {
  it("turns ids into readable names", () => {
    expect(defaultName("muscle:lower-back")).toBe("Lower back");
    expect(defaultName("muscle:chest")).toBe("Chest");
  });
});
