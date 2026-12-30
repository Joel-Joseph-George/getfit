import { describe, expect, it } from "vitest";
import { sampleCatalog } from "./fixtures.ts";
import { Catalog, type CatalogInput } from "./schema.ts";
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
    ["zero-gram portion", (c: CatalogInput) => void (c.foods[3]!.portions![0]!.grams = 0)],
    ["empty name", (c: CatalogInput) => void (c.foods[0]!.name = "   ")],
    [
      "exercise with no primary muscles",
      (c: CatalogInput) => void (c.exercises[0]!.primaryMuscles = []),
    ],
    ["recipe without ingredients", (c: CatalogInput) => void (c.recipes[0]!.ingredients = [])],
    ["invalid source URL", (c: CatalogInput) => void (c.sources[0]!.url = "not a url")],
    [
      "photo folder on another site",
      (c: CatalogInput) => void (c.sources[0]!.assetBaseUrl = "//evil.example/photos/"),
    ],
    [
      "photo folder without its last slash",
      (c: CatalogInput) => void (c.sources[0]!.assetBaseUrl = "/photos/v1"),
    ],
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
      c.foods[3]!.portions = [
        { id: "piece", label: "piece", grams: 90, isDefault: true },
        { id: "piece", label: "big piece", grams: 120, isDefault: true },
      ];
    });
    const m = messages(r).join("\n");
    expect(m).toMatch(/duplicate portion "piece"/);
    expect(m).toMatch(/2 default portions/);
  });

  it("rejects food → recipe links that are missing or point elsewhere", () => {
    expect(messages(validateWith((c) => void (c.foods[3]!.recipe = "recipe:nope"))).join()).toMatch(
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
      c.foods[3]!.kind = "ingredient";
    });
    expect(messages(nonDish).join()).toMatch(/is a ingredient, not a dish/);
    const noBackLink = validateWith((c) => void delete c.foods[3]!.recipe);
    expect(messages(noBackLink).join()).toMatch(/does not point back/);
  });

  it("rejects unknown ingredients", () => {
    const r = validateWith((c) =>
      c.recipes[0]!.ingredients.push({ food: "food:test:ghee", grams: 5 }),
    );
    expect(messages(r).join()).toMatch(/ingredients\[3\]\.food: unknown food "food:test:ghee"/);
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
        per100g: { kcal: 245.2, proteinG: 3.57, carbsG: 42.55, fatG: 6.55, fibreG: 2.79 },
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
    const r = validateWith((c) => {
      c.foods.push({
        id: "food:test:odd",
        name: "Odd",
        kind: "ingredient",
        category: "Test",
        per100g: { kcal: 100, proteinG: 6, carbsG: 80, fatG: 1.4 },
        source: { source: "test-data", id: "odd" },
      });
    });
    expect(r.ok).toBe(true);
    expect(r.warnings[0]!.message).toMatch(/differs >15% from macros/);
  });

  it("warns about dishes without portions and exercises without images", () => {
    const r = validateWith((c) => {
      c.foods[3]!.portions = [];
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

describe("validateCatalog — recipe nutrition", () => {
  it("rejects a dish whose stated nutrition doesn't match its recipe", () => {
    const r = validateWith((c) => void (c.foods[3]!.per100g.kcal = 222));
    expect(messages(r)).toContain(
      "foods[food:test:puttu].per100g: kcal is 222 but the recipe gives 239.2",
    );
  });

  it("rejects missing or invented optional nutrients", () => {
    const missing = validateWith((c) => void delete c.foods[3]!.per100g.fibreG);
    expect(messages(missing).join()).toMatch(/fibreG is missing but the recipe gives 2.45/);
    const invented = validateWith((c) => void (c.foods[3]!.per100g.sodiumMg = 5));
    expect(messages(invented).join()).toMatch(/sodiumMg is 5 but the recipe gives unknown/);
  });

  it("reports a recipe the calculator can't compute", () => {
    const r = validateWith((c) => void (c.recipes[0]!.cookedYieldG = 9999));
    expect(messages(r).join()).toMatch(
      /recipes\[recipe:puttu\]: cooked yield 9999 g is more than the 400 g/,
    );
  });
});

describe("validateCatalog — dependencies", () => {
  /** Splits the sample into an ingredient part and a recipe part that depends on it. */
  function split() {
    const full = sampleCatalog();
    const ingredients = Catalog.parse({
      ...full,
      foods: full.foods.slice(0, 3),
      recipes: [],
      exercises: [],
      muscles: [],
    });
    const own = { source: "test-recipes", id: "puttu" };
    const recipePart = {
      ...full,
      sources: [
        {
          id: "test-recipes",
          name: "Test recipes",
          url: "https://example.org",
          licence: "CC0-1.0",
        },
      ],
      foods: full.foods.slice(3).map((f) => ({ ...f, source: own })),
      recipes: full.recipes.map((r) => ({ ...r, source: own })),
      exercises: [],
      muscles: [],
    };
    return { ingredients, recipePart };
  }

  it("lets a part reference foods and sources from its dependencies", () => {
    const { ingredients, recipePart } = split();
    expect(validateCatalog(recipePart).ok).toBe(false);
    const r = validateCatalog(recipePart, { dependencies: [ingredients] });
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  it("still recomputes recipes against dependency foods", () => {
    const { ingredients, recipePart } = split();
    ingredients.foods[0]!.per100g.kcal = 400;
    const r = validateCatalog(recipePart, { dependencies: [ingredients] });
    expect(messages(r).join()).toMatch(/kcal is 239.2 but the recipe gives/);
  });

  it("rejects ids that redefine a dependency's", () => {
    const { ingredients } = split();
    const r = validateCatalog(sampleCatalog(), { dependencies: [ingredients] });
    const m = messages(r);
    expect(m).toContain(
      'foods[food:test:rice-flour]: id "food:test:rice-flour" is already defined in a dependency',
    );
    expect(m).toContain('sources[test-data]: id "test-data" is already defined in a dependency');
  });

  it("only allows recipes for the part's own dishes", () => {
    const { ingredients, recipePart } = split();
    recipePart.recipes[0]!.food = "food:test:rice-flour";
    const r = validateCatalog(recipePart, { dependencies: [ingredients] });
    expect(messages(r).join()).toMatch(
      /recipes\[recipe:puttu\]\.food: unknown food "food:test:rice-flour"/,
    );
  });
});
