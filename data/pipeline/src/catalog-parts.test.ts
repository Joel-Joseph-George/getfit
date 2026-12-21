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

describe("ifct part", () => {
  const result = validateCatalog(read("ifct.json"));

  it("is a valid catalog", () => {
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  const catalog = (result.ok ? result.catalog : undefined) as Catalog;
  const byCode = new Map(catalog.foods.map((f) => [f.source.id, f]));

  it("has every IFCT food, all from the pinned MIT release", () => {
    expect(catalog.foods.length).toBe(542);
    expect(catalog.sources).toEqual([
      expect.objectContaining({
        id: "ifct2017",
        version: "@ifct2017/compositions@2.0.9",
        licence: expect.stringMatching(/^MIT/),
      }),
    ]);
  });

  it("has no zero-energy foods that contain macros", () => {
    const bad = catalog.foods.filter(
      (f) => f.per100g.kcal === 0 && f.per100g.proteinG + f.per100g.carbsG + f.per100g.fatG > 1,
    );
    expect(bad.map((f) => f.name)).toEqual([]);
  });

  it("explains every corrected value", () => {
    const corrected = catalog.foods.filter((f) => f.notes);
    expect(corrected.map((f) => f.source.id).sort()).toEqual(
      [
        "N001",
        ...Array.from({ length: 14 }, (_, i) => `T${String(i + 1).padStart(3, "0")}`),
      ].sort(),
    );
  });

  // [code, name fragment, kcal, protein g] — kcal within 2%, protein within 0.1 g
  it.each([
    ["A015", "Rice, raw, milled", 356.4, 7.94],
    ["A014", "Rice, parboiled", 351.6, 7.81],
    ["A019", "Wheat flour, atta", 320.3, 10.57],
    ["B021", "Red gram, dal", 330.8, 21.7],
    ["B001", "Bengal gram, dal", 329.1, 21.55],
    ["L002", "Milk, whole, Cow", 72.9, 3.26],
    ["M001", "Egg, poultry, whole, raw", 134.8, 13.28],
    ["N003", "Chicken, poultry, breast", 168.3, 21.81],
    ["N001", "Chicken, poultry, leg", 191.5, 19.44],
    ["P071", "Sardine", 152.2, 17.91],
    ["P034", "Mackerel", 101.1, 21.51],
    ["H006", "Coconut, kernal, dry", 624, 7.27],
    ["T001", "Coconut oil", 900, 0],
    ["T013", "Ghee", 900, 0],
    ["E009", "Banana, ripe, montham", 110.7, 1.25],
    ["I001", "Jaggery", 353.7, 1.85],
  ])("%s %s: %d kcal, %d g protein", (code, name, kcal, protein) => {
    const f = byCode.get(code);
    expect(f?.name).toContain(name);
    expect(f?.per100g.kcal).toBeGreaterThan(kcal * 0.98);
    expect(f?.per100g.kcal).toBeLessThan(kcal * 1.02 + 0.01);
    expect(f?.per100g.proteinG).toBeCloseTo(protein, 1);
  });

  it("makes Kerala names searchable", () => {
    expect(byCode.get("P071")?.aliases).toContain("Nalla Mathi");
  });
});

describe("indb part", () => {
  const result = validateCatalog(read("indb.json"));

  it("is a valid catalog", () => {
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  const catalog = (result.ok ? result.catalog : undefined) as Catalog;
  const byCode = new Map(catalog.foods.map((f) => [f.source.id, f]));

  it("has the reliable INDB recipes, pinned to a commit", () => {
    expect(catalog.foods.length).toBe(860);
    expect(catalog.sources[0]).toMatchObject({
      id: "indb",
      version: expect.stringMatching(/^[0-9a-f]{40}$/),
    });
  });

  it("has no dish whose energy contradicts its macros by more than 40%", () => {
    const bad = catalog.foods.filter((f) => {
      const implied = 4 * f.per100g.proteinG + 4 * f.per100g.carbsG + 9 * f.per100g.fatG;
      return implied > 0 && Math.abs(f.per100g.kcal - implied) / implied > 0.4;
    });
    expect(bad.map((f) => f.name)).toEqual([]);
  });

  it("leaves out deep-fried recipes that count the whole pan of frying oil", () => {
    // Pea kofta curry, Potato pakora, Masala vada, Poori, and Boiled egg (drained
    // water): see data/catalog/README.md.
    for (const code of ["ASC198", "ASC351", "ASC378", "ASC107", "ASC056"]) {
      expect(byCode.has(code), code).toBe(false);
    }
  });

  // [code, name fragment, kcal per 100 g, default portion label, grams]
  it.each([
    ["ASC144", "Idli", 137.5, "idli", 25],
    ["ASC146", "Masala dosa", 164.6, "dosa", 210],
    ["ASC167", "Sambar", 96.9, "bowl", 257],
    ["ASC219", "Avial", 124.6, "bowl", 335],
    ["ASC246", "Fish curry", 111.1, "bowl", 254],
    ["BFP153", "Appam", 267.7, "appam", 153],
    ["OSR105", "Rice puttu", 82, "puttu", 420],
    ["ASC122", "Mutton biryani", 190.8, "plate", 208],
    ["BFP090", "Chicken stew", 127.5, "bowl", 297],
  ])("%s %s: %d kcal, %s ≈ %d g", (code, name, kcal, label, grams) => {
    const f = byCode.get(code);
    expect(f?.name).toContain(name);
    expect(f?.per100g.kcal).toBeCloseTo(kcal, 0);
    expect(f?.portions[0]).toMatchObject({ label, grams, isDefault: true });
  });

  it("makes common names searchable", () => {
    expect(byCode.get("ASC147")?.aliases).toEqual(["Suji dosa", "Rava dosa"]);
    expect(byCode.get("OSR105")?.aliases).toContain("Ari puttu");
  });
});

describe("usda parts", () => {
  const parts = ["usda-sr-legacy", "usda-foundation", "usda-fndds"].map((name) => {
    const result = validateCatalog(read(`${name}.json`));
    return { name, result };
  });

  it.each(parts)("$name is a valid catalog", ({ result }) => {
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  const foods = parts.flatMap(({ result }) => (result.ok ? result.catalog.foods : []));
  const byFdc = new Map(foods.map((f) => [f.source.id, f]));

  it("has the expected number of foods per release", () => {
    expect(parts.map(({ result }) => (result.ok ? result.catalog.foods.length : 0))).toEqual([
      7793, 419, 5431,
    ]);
  });

  // [fdc id, name fragment, kcal, protein g, fat g] — checked against FoodData Central
  it.each([
    ["173468", "Salt, table", 0, 0, 0],
    ["169655", "Sugars, granulated", 387, 0, 0],
    ["169714", "Rice flour, white", 366, 5.95, 1.42],
    ["170172", "coconut milk, raw", 230, 2.29, 23.84],
    ["171284", "Yogurt, plain, whole milk", 61, 3.47, 3.25],
    ["173647", "water, tap, drinking", 0, 0, 0],
    ["2706920", "Hamburger, NFS", 288, 0, 0],
    ["2708357", "Pasta, cooked", 157, 0, 0],
  ])("%s %s: %d kcal", (fdc, name, kcal, protein, fat) => {
    const f = byFdc.get(fdc);
    expect(f?.name).toContain(name);
    expect(f?.per100g.kcal).toBeCloseTo(kcal, 0);
    if (protein) expect(f?.per100g.proteinG).toBeCloseTo(protein, 1);
    if (fat) expect(f?.per100g.fatG).toBeCloseTo(fat, 1);
  });

  it("salt carries its sodium (used by Kerala recipes)", () => {
    expect(byFdc.get("173468")?.per100g.sodiumMg).toBe(38758);
  });

  // Every word must appear, in any order ("fried rice" finds "Rice, fried, with chicken").
  it.each(["fried rice", "hamburger", "pasta", "cheese pizza", "chow mein"])(
    'searching "%s" finds a sourced USDA dish with a portion',
    (query) => {
      const words = query.split(" ");
      const hit = foods.find(
        (f) =>
          f.kind === "dish" &&
          f.portions.length > 0 &&
          words.every((w) => f.name.toLowerCase().includes(w)),
      );
      expect(hit?.source.source).toMatch(/^usda-/);
    },
  );

  it("never stores fibre inside available carbohydrate below zero", () => {
    expect(foods.filter((f) => f.per100g.carbsG < 0)).toEqual([]);
  });
});

describe("kerala part (dishes built from cited recipes)", () => {
  const deps = ["ifct", "usda-sr-legacy", "usda-foundation", "usda-fndds"].map((name) => {
    const result = validateCatalog(read(`${name}.json`));
    return (result.ok ? result.catalog : undefined) as Catalog;
  });
  const result = validateCatalog(read("kerala.json"), { dependencies: deps });

  // The validator recomputes every dish from its recipe, so this also proves that
  // no nutrition number in the part was typed in by hand.
  it("is a valid catalog whose numbers match its recipes", () => {
    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  const catalog = (result.ok ? result.catalog : undefined) as Catalog;
  const byId = new Map(catalog.foods.map((f) => [f.id, f]));

  it("gives every dish a cited recipe, a Malayalam name and a default serving", () => {
    expect(catalog.foods.length).toBeGreaterThanOrEqual(19);
    for (const f of catalog.foods) {
      expect(f.cuisine).toBe("kerala");
      expect(f.recipe).toBe(`recipe:kerala-${f.source.id}`);
      expect(f.notes).toMatch(/Amounts from ".+" \(https:\/\//);
      expect(f.nameMl).toMatch(/[\u0D00-\u0D7F]/);
      expect(f.portions.filter((p) => p.isDefault)).toHaveLength(1);
    }
  });

  it("only uses sourced ingredients (IFCT or USDA)", () => {
    const used = catalog.recipes.flatMap((r) => r.ingredients.map((i) => i.food));
    expect(used.filter((id) => !/^food:(ifct|usda):/.test(id))).toEqual([]);
  });

  // Sanity bands, not exact values: dry staples are energy-dense, curries are not.
  it.each([
    ["food:kerala:puttu", 200, 260],
    ["food:kerala:idiyappam", 90, 140],
    ["food:kerala:parippu-curry", 80, 140],
    ["food:kerala:meen-curry", 100, 170],
    ["food:kerala:beef-ularthiyathu", 110, 200],
    ["food:kerala:vegetable-stew", 50, 110],
  ])("%s is between %d and %d kcal per 100 g", (id, low, high) => {
    const kcal = byId.get(id)?.per100g.kcal ?? 0;
    expect(kcal).toBeGreaterThan(low);
    expect(kcal).toBeLessThan(high);
  });

  it("finds dishes by their everyday names", () => {
    const names = catalog.foods.flatMap((f) => [f.name, ...f.aliases]);
    for (const n of [
      "Appam",
      "Kerala fish curry",
      "Prawn roast",
      "Moru curry",
      "String hoppers",
      "Dosa",
      "Idli",
      "Sambar",
      "Ghee rice",
      "Upma",
    ]) {
      expect(names).toContain(n);
    }
  });

  it("covers about 100 dishes across breakfasts, curries, snacks and sweets", () => {
    expect(catalog.foods.length).toBeGreaterThanOrEqual(95);
    const categories = new Set(catalog.foods.map((f) => f.category));
    for (const c of ["Breakfast", "Curry", "Side dish", "Snack", "Sweet", "Rice", "Drink"]) {
      expect(categories, c).toContain(c);
    }
  });

  // kcal-vs-macros: 4/4/9 Atwater factors. USDA counts fibre at 2 kcal/g, so allow
  // either convention (same rule as the validator). No exceptions are needed.
  it("has energy consistent with its macros for every dish", () => {
    const off = catalog.foods.filter((f) => {
      const { kcal, proteinG, carbsG, fatG, fibreG = 0 } = f.per100g;
      const implied = 4 * proteinG + 4 * carbsG + 9 * fatG;
      if (implied < 5) return kcal > 5;
      const near = (x: number) => Math.abs(kcal - x) / x <= 0.15;
      return !near(implied) && !near(implied + 2 * fibreG);
    });
    expect(off.map((f) => f.id)).toEqual([]);
  });

  it("says where every logging unit other than the default comes from", () => {
    for (const f of catalog.foods) {
      for (const p of f.portions.filter((x) => !x.isDefault)) {
        expect(p.note, `${f.id} ${p.id}`).toMatch(/\S/);
      }
    }
  });

  it("derives count units only from a yield the reference states", () => {
    for (const f of catalog.foods) {
      for (const p of f.portions.filter((x) => !["serving", "100g"].includes(x.id))) {
        if (f.id === "food:kerala:palappam") continue; // author's stated yield, quoted in the note
        expect(p.note, `${f.id} ${p.id}`).toMatch(/^The recipe (makes|yields) /);
      }
    }
  });

  it("logs piece foods by the piece first and keeps a serving", () => {
    for (const [slug, unit] of [
      ["puttu", "puttu"],
      ["palappam", "appam"],
      ["idiyappam", "idiyappam"],
      ["dosa", "dosa"],
      ["idli", "idli"],
      ["pathiri", "pathiri"],
      ["kozhukkatta", "kozhukkatta"],
      ["kerala-plum-cake", "slice"],
      ["kerala-porotta", "parotta"],
    ]) {
      const f = byId.get(`food:kerala:${slug}`);
      expect(f?.portions[0], slug).toMatchObject({ id: unit, isDefault: true });
      expect(
        f?.portions.map((p) => p.id),
        slug,
      ).toContain("serving");
    }
  });

  // Fixed values from the committed recipes: [slug, kcal per 100 g, default portion, grams].
  // A change here means a recipe file changed; check it was intended.
  it.each([
    ["dosa", 238.4, "dosa", 72.5],
    ["idli", 167.8, "idli", 36.7],
    ["puttu", 245.3, "puttu", 151.2],
    ["palappam", 153.4, "appam", 68.1],
    ["idiyappam", 118.4, "idiyappam", 43.5],
    ["kerala-plum-cake", 398.9, "slice", 72.1],
    ["avalose-unda", 284.5, "unda", 27],
    ["sambar", 69, "serving", 265.3],
    ["thalassery-biryani", 165, "serving", 727.9],
    ["fish-molee", 151.3, "serving", 437.5],
    ["naranga-achar", 188, "cup", 218.8],
  ] as const)("%s: %d kcal per 100 g, 1 %s = %d g", (slug, kcal, unit, grams) => {
    const f = byId.get(`food:kerala:${slug}`);
    expect(f?.per100g.kcal).toBeCloseTo(kcal, 0);
    expect(f?.portions.find((p) => p.isDefault)).toMatchObject({ id: unit, grams });
  });
});
