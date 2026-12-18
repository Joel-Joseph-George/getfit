import { describe, expect, it } from "vitest";
import { sampleCatalog } from "./fixtures.ts";
import type { CatalogInput } from "./schema.ts";
import { formatPath, validateCatalog, type ValidationResult } from "./validate.ts";

const errorsOf = (r: ValidationResult) => (r.ok ? [] : r.errors);
const messages = (r: ValidationResult) => errorsOf(r).map((e) => `${e.path}: ${e.message}`);

/** Clone the sample, let the test mutate it, validate. */
function validateWith(mutate: (c: CatalogInput) => void): ValidationResult {
  const c = structuredClone(sampleCatalog());
  mutate(c);
  return validateCatalog(c);
}

describe("validateCatalog — valid input", () => {
  it("accepts the sample catalog without warnings", () => {
    const r = validateCatalog(sampleCatalog());
    expect(messages(r)).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it("applies defaults (aliases, portions, secondary muscles)", () => {
    const r = validateWith((c) => {
      delete c.exercises[0]!.aliases;
      delete c.exercises[0]!.secondaryMuscles;
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.catalog.exercises[0]!.aliases).toEqual([]);
      expect(r.catalog.exercises[0]!.secondaryMuscles).toEqual([]);
      expect(r.catalog.foods[0]!.portions).toEqual([]);
    }
  });
});

describe("validateCatalog — schema errors", () => {
  it.each([
    ["null input", null],
    ["a string", "catalog"],
    ["an empty object", {}],
  ])("rejects %s without throwing", (_, input) => {
    const r = validateCatalog(input);
    expect(r.ok).toBe(false);
    expect(errorsOf(r).length).toBeGreaterThan(0);
  });

  it("rejects an unsupported schema version", () => {
    const r = validateWith((c) => void ((c as { schemaVersion: number }).schemaVersion = 99));
    expect(messages(r).join()).toMatch(/schemaVersion/);
  });

  it("rejects unknown keys (typos in source data)", () => {
    const r = validateWith(
      (c) => void ((c.foods[0]!.per100g as Record<string, unknown>)["protien"] = 3),
    );
    expect(messages(r).join()).toMatch(/foods\[0\]\.per100g/);
  });

  it.each([
    ["badly formed muscle id", (c: CatalogInput) => void (c.muscles[0]!.id = "Pectorals")],
    ["badly formed food id", (c: CatalogInput) => void (c.foods[0]!.id = "rice")],
    ["negative kcal", (c: CatalogInput) => void (c.foods[0]!.per100g.kcal = -1)],
    ["NaN protein", (c: CatalogInput) => void (c.foods[0]!.per100g.proteinG = Number.NaN)],
    ["zero-gram portion", (c: CatalogInput) => void (c.foods[2]!.portions![0]!.grams = 0)],
    ["empty name", (c: CatalogInput) => void (c.foods[0]!.name = "   ")],
    [
      "exercise with no primary muscles",
      (c: CatalogInput) => void (c.exercises[0]!.primaryMuscles = []),
    ],
    ["recipe without ingredients", (c: CatalogInput) => void (c.recipes[0]!.ingredients = [])],
    ["invalid source URL", (c: CatalogInput) => void (c.sources[0]!.url = "not a url")],
    [
      "missing source ref",
      (c: CatalogInput) => void delete (c.foods[0] as Partial<CatalogInput["foods"][0]>).source,
    ],
  ])("rejects %s", (_, mutate) => {
    expect(validateWith(mutate).ok).toBe(false);
  });

  it("reports paths for schema errors", () => {
    const r = validateWith((c) => void (c.foods[1]!.per100g.fatG = -5));
    expect(errorsOf(r)[0]!.path).toBe("foods[1].per100g.fatG");
  });
});

describe("validateCatalog — integrity errors", () => {
  it("rejects duplicate ids", () => {
    const r = validateWith((c) => c.muscles.push({ ...c.muscles[0]! }));
    expect(messages(r)).toContain('muscles[3].id: duplicate id "muscle:pectorals"');
  });

  it("rejects unknown sources on every kind of row", () => {
    const r = validateWith((c) => {
      c.exercises[0]!.source.source = "nope";
      c.foods[0]!.source.source = "nope";
      c.recipes[0]!.source.source = "nope";
    });
    expect(messages(r).filter((m) => m.includes('unknown source "nope"'))).toHaveLength(3);
  });

  it("rejects unknown and duplicated muscles", () => {
    const r = validateWith((c) => {
      c.exercises[0]!.primaryMuscles = ["muscle:pectorals", "muscle:pectorals", "muscle:glutes"];
    });
    const m = messages(r).join("\n");
    expect(m).toMatch(/listed twice/);
    expect(m).toMatch(/unknown muscle "muscle:glutes"/);
  });

  it("rejects a muscle that is both primary and secondary", () => {
    const r = validateWith((c) => void (c.exercises[0]!.secondaryMuscles = ["muscle:pectorals"]));
    expect(messages(r).join()).toMatch(/both primary and secondary/);
  });

  it("rejects impossible macros (> 100 g per 100 g)", () => {
    const r = validateWith(
      (c) => void (c.foods[0]!.per100g = { kcal: 500, proteinG: 60, carbsG: 50, fatG: 1 }),
    );
    expect(messages(r).join()).toMatch(/more than 100 g per 100 g/);
  });

  it("rejects duplicate portions and multiple defaults", () => {
    const r = validateWith((c) => {
      c.foods[2]!.portions = [
        { id: "piece", label: "piece", grams: 90, isDefault: true },
        { id: "piece", label: "big piece", grams: 120, isDefault: true },
      ];
    });
    const m = messages(r).join("\n");
    expect(m).toMatch(/duplicate portion "piece"/);
    expect(m).toMatch(/2 default portions/);
  });

  it("rejects food → recipe links that are missing or point elsewhere", () => {
    expect(messages(validateWith((c) => void (c.foods[2]!.recipe = "recipe:nope"))).join()).toMatch(
      /unknown recipe "recipe:nope"/,
    );
    const r = validateWith((c) => void (c.foods[0]!.recipe = "recipe:puttu"));
    expect(messages(r).join()).toMatch(/belongs to "food:test:puttu"/);
  });

  it("rejects recipes for unknown foods, non-dishes, or without a back-link", () => {
    expect(
      messages(validateWith((c) => void (c.recipes[0]!.food = "food:test:nope"))).join(),
    ).toMatch(/unknown food "food:test:nope"/);
    const nonDish = validateWith((c) => {
      c.foods[2]!.kind = "ingredient";
    });
    expect(messages(nonDish).join()).toMatch(/is a ingredient, not a dish/);
    const noBackLink = validateWith((c) => void delete c.foods[2]!.recipe);
    expect(messages(noBackLink).join()).toMatch(/does not point back/);
  });

  it("rejects unknown ingredients", () => {
    const r = validateWith((c) =>
      c.recipes[0]!.ingredients.push({ food: "food:test:ghee", grams: 5 }),
    );
    expect(messages(r).join()).toMatch(/ingredients\[2\]\.food: unknown food "food:test:ghee"/);
  });

  it("rejects a dish that uses itself", () => {
    const r = validateWith((c) =>
      c.recipes[0]!.ingredients.push({ food: "food:test:puttu", grams: 10 }),
    );
    expect(messages(r).join()).toMatch(/recipe cycle: food:test:puttu → food:test:puttu/);
  });

  it("rejects longer recipe cycles once", () => {
    const r = validateWith((c) => {
      c.foods.push({
        id: "food:test:puttu-mix",
        name: "Puttu mix",
        kind: "dish",
        category: "Mixes",
        per100g: { kcal: 360, proteinG: 6, carbsG: 78, fatG: 2 },
        portions: [{ id: "cup", label: "cup", grams: 100 }],
        recipe: "recipe:puttu-mix",
        source: { source: "test-data", id: "mix" },
      });
      c.recipes.push({
        id: "recipe:puttu-mix",
        food: "food:test:puttu-mix",
        ingredients: [{ food: "food:test:puttu", grams: 100 }],
        source: { source: "test-data", id: "mix-recipe" },
      });
      c.recipes[0]!.ingredients.push({ food: "food:test:puttu-mix", grams: 10 });
    });
    expect(messages(r).filter((m) => m.includes("recipe cycle"))).toHaveLength(1);
  });

  it("accepts a nested (acyclic) recipe", () => {
    const r = validateWith((c) => {
      c.foods.push({
        id: "food:test:puttu-plate",
        name: "Puttu plate",
        kind: "dish",
        category: "Meals",
        per100g: { kcal: 222, proteinG: 4, carbsG: 38, fatG: 6 },
        portions: [{ id: "plate", label: "plate", grams: 250 }],
        recipe: "recipe:puttu-plate",
        source: { source: "test-data", id: "plate" },
      });
      c.recipes.push({
        id: "recipe:puttu-plate",
        food: "food:test:puttu-plate",
        ingredients: [
          { food: "food:test:puttu", grams: 180 },
          { food: "food:test:coconut-grated", grams: 10 },
        ],
        source: { source: "test-data", id: "plate-recipe" },
      });
    });
    expect(messages(r)).toEqual([]);
  });
});

describe("validateCatalog — warnings", () => {
  it("warns (but passes) when kcal is far from macros", () => {
    const r = validateWith((c) => void (c.foods[0]!.per100g.kcal = 100));
    expect(r.ok).toBe(true);
    expect(r.warnings[0]!.message).toMatch(/differs >15% from macros/);
  });

  it("warns about dishes without portions and exercises without images", () => {
    const r = validateWith((c) => {
      c.foods[2]!.portions = [];
      c.exercises[0]!.images = [];
    });
    expect(r.ok).toBe(true);
    const w = r.warnings.map((x) => x.message).join("\n");
    expect(w).toMatch(/has no portions/);
    expect(w).toMatch(/has no images/);
  });
});

describe("formatPath", () => {
  it("formats nested paths", () => {
    expect(formatPath(["foods", 3, "per100g", "kcal"])).toBe("foods[3].per100g.kcal");
    expect(formatPath([])).toBe("(root)");
    expect(formatPath([0, "a"])).toBe("[0].a");
  });
});
