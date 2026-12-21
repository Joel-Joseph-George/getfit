import { readFileSync } from "node:fs";
import { Catalog, validateCatalog } from "@getfit/catalog";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { buildCollection, type RecipeSource } from "./build.ts";

const fixture = (f: string) =>
  parse(
    readFileSync(new URL(`../../test/fixtures/recipes/sample/${f}`, import.meta.url), "utf8"),
  ) as Record<string, unknown>;
const collection = fixture("collection.yaml");
const puttu = fixture("puttu.yaml");
/** The sample catalog's ingredients (rice flour, coconut, water) as the dependency part. */
const full = sampleCatalog();
const ingredients = Catalog.parse({ ...full, foods: full.foods.slice(0, 3), recipes: [] });
const build = (recipes: RecipeSource[], c: unknown = collection) =>
  buildCollection({ collection: c, recipes, dependencies: [ingredients] });
const messages = (errors: { path: string; message: string }[]) =>
  errors.map((e) => `${e.path}: ${e.message}`);

describe("buildCollection", () => {
  it("computes the dish from its ingredients and derives count-based portions", () => {
    const { catalog, errors } = build([{ name: "puttu", data: puttu }]);
    expect(errors).toEqual([]);
    expect(catalog.foods).toEqual([
      {
        id: "food:test:puttu",
        name: "Puttu",
        nameMl: "പുട്ട്",
        aliases: ["Rice puttu"],
        kind: "dish",
        cuisine: "kerala",
        category: "Breakfast",
        // Same numbers the shared calculator gives for this recipe.
        per100g: { kcal: 239.2, proteinG: 3.59, carbsG: 44.08, fatG: 5.08, fibreG: 2.45 },
        portions: [
          { id: "piece", label: "1 piece (cylinder)", grams: 95, isDefault: true },
          {
            id: "cup",
            label: "1 cup, crumbled",
            grams: 120,
            isDefault: false,
            note: "weight of 1 cup stated by the reference",
          },
        ],
        recipe: "recipe:test-puttu",
        notes:
          'Nutrition computed from the recipe\'s ingredients. Amounts from "Example puttu recipe" (https://example.org/puttu).',
        source: { source: "test-recipes", id: "puttu" },
      },
    ]);
    expect(catalog.recipes[0]).toMatchObject({
      id: "recipe:test-puttu",
      cookedYieldG: 380,
      ingredients: [
        { food: "food:test:rice-flour", grams: 200 },
        { note: "freshly grated" },
        { grams: 150 },
      ],
    });
  });

  it("produces a part that validates against its dependencies", () => {
    const { catalog } = build([{ name: "puttu", data: puttu }]);
    const result = validateCatalog(catalog, { dependencies: [ingredients] });
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("orders dishes by file name and appends notes", () => {
    const { catalog } = build([
      { name: "z-puttu", data: { ...puttu, notes: "Steamed in a bamboo puttu kutti." } },
      { name: "a-puttu", data: puttu },
    ]);
    expect(catalog.foods.map((f) => f.id)).toEqual(["food:test:a-puttu", "food:test:z-puttu"]);
    expect(catalog.foods[1]?.notes).toMatch(/\. Steamed in a bamboo puttu kutti\.$/);
  });

  it("reports every broken file and keeps the good ones", () => {
    const { catalog, errors } = build([
      { name: "puttu", data: puttu },
      { name: "Bad Name", data: puttu },
      { name: "typo", data: { ...puttu, ingredient: [] } },
      { name: "unknown", data: { ...puttu, ingredients: [{ food: "food:test:ghee", grams: 5 }] } },
      { name: "heavy", data: { ...puttu, cookedYieldG: 900 } },
      {
        name: "two-defaults",
        data: {
          ...puttu,
          portions: [
            { id: "a", label: "a", grams: 1, default: true },
            { id: "b", label: "b", grams: 2, default: true },
          ],
        },
      },
      { name: "both", data: { ...puttu, portions: [{ id: "a", label: "a", grams: 1, count: 2 }] } },
      { name: "http", data: { ...puttu, reference: { title: "x", url: "http://example.org" } } },
      {
        name: "no-note",
        data: {
          ...puttu,
          portions: [
            { id: "serving", label: "1 serving", count: 2, default: true },
            { id: "cup", label: "1 cup", grams: 120 },
          ],
        },
      },
    ]);
    expect(catalog.foods.map((f) => f.id)).toEqual([
      "food:test:no-note",
      "food:test:puttu",
      "food:test:two-defaults",
    ]);
    const m = messages(errors).join("\n");
    expect(m).toMatch(/^Bad Name\.yaml: file name must be a lowercase slug/m);
    expect(m).toMatch(/^typo\.yaml(:ingredients)?: /m);
    expect(m).toMatch(/^unknown\.yaml:ingredients\[0\]\.food: unknown food "food:test:ghee"/m);
    expect(m).toMatch(/^heavy\.yaml: cooked yield 900 g is more than the 400 g/m);
    expect(m).toMatch(/^two-defaults\.yaml:portions: 2 default portions/m);
    expect(m).toMatch(/^both\.yaml:portions\[0\]: give exactly one of grams or count/m);
    expect(m).toMatch(/^http\.yaml:reference\.url: /m);
    expect(m).toMatch(/^no-note\.yaml:portions\[1\]\.note: portion "cup" needs a note/m);
  });

  it("reports a broken collection.yaml", () => {
    const { catalog, errors } = build([{ name: "puttu", data: puttu }], {
      ...collection,
      foodPrefix: "Not A Slug",
    });
    expect(catalog.foods).toEqual([]);
    expect(messages(errors)).toEqual([expect.stringMatching(/^collection\.yaml:foodPrefix: /)]);
  });
});
