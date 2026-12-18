// Spot-checks on the committed, generated catalog parts (data/catalog/parts).
import { readFileSync } from "node:fs";
import { validateCatalog, type Catalog } from "@getfit/catalog";
import { describe, expect, it } from "vitest";

const read = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../catalog/parts/${name}`, import.meta.url), "utf8"));

describe("exercises part", () => {
  const result = validateCatalog(read("exercises.json"));

  it("is a valid catalog", () => {
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  const catalog = (result.ok ? result.catalog : undefined) as Catalog;
  const byId = new Map(catalog.exercises.map((e) => [e.id, e]));

  it("has the full upstream set and every muscle in use", () => {
    expect(catalog.exercises.length).toBeGreaterThanOrEqual(850);
    const used = new Set(
      catalog.exercises.flatMap((e) => [...e.primaryMuscles, ...e.secondaryMuscles]),
    );
    expect([...used].sort()).toEqual(catalog.muscles.map((m) => m.id).sort());
  });

  it("only lacks images for a handful of exercises", () => {
    expect(catalog.exercises.filter((e) => e.images.length === 0).length).toBeLessThanOrEqual(20);
  });

  it.each([
    ["ex:barbell-bench-press-medium-grip", "muscle:chest", "horizontal-push", "barbell"],
    ["ex:barbell-incline-bench-press-medium-grip", "muscle:chest", "horizontal-push", "barbell"],
    ["ex:dumbbell-bench-press", "muscle:chest", "horizontal-push", "dumbbell"],
    ["ex:pushups", "muscle:chest", "horizontal-push", "bodyweight"],
    ["ex:barbell-squat", "muscle:quadriceps", "squat", "barbell"],
    ["ex:leg-press", "muscle:quadriceps", "squat", "machine"],
    ["ex:barbell-deadlift", "muscle:lower-back", "hinge", "barbell"],
    ["ex:romanian-deadlift", "muscle:hamstrings", "hinge", "barbell"],
    ["ex:barbell-hip-thrust", "muscle:glutes", "hinge", "barbell"],
    ["ex:pullups", "muscle:lats", "vertical-pull", "bodyweight"],
    ["ex:wide-grip-lat-pulldown", "muscle:lats", "vertical-pull", "cable"],
    ["ex:bent-over-barbell-row", "muscle:middle-back", "horizontal-pull", "barbell"],
    ["ex:seated-cable-rows", "muscle:middle-back", "horizontal-pull", "cable"],
    ["ex:standing-military-press", "muscle:shoulders", "vertical-push", "barbell"],
    ["ex:dips-triceps-version", "muscle:triceps", "vertical-push", "bodyweight"],
    ["ex:hammer-curls", "muscle:biceps", "isolation-upper", "dumbbell"],
    ["ex:leg-extensions", "muscle:quadriceps", "isolation-lower", "machine"],
    ["ex:seated-leg-curl", "muscle:hamstrings", "isolation-lower", "machine"],
    ["ex:barbell-walking-lunge", "muscle:quadriceps", "lunge", "barbell"],
    ["ex:plank", "muscle:abdominals", "core", "bodyweight"],
    ["ex:farmers-walk", "muscle:forearms", "carry", "other"],
  ])("%s: %s, %s, %s", (id, muscle, pattern, equipment) => {
    const e = byId.get(id);
    expect(e, `${id} missing`).toBeDefined();
    expect(e?.primaryMuscles).toContain(muscle);
    expect(e?.movementPattern).toBe(pattern);
    expect(e?.equipment).toContain(equipment);
  });
});
