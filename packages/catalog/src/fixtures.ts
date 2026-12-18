import { CATALOG_SCHEMA_VERSION, type CatalogInput } from "./schema.ts";

/**
 * Small, valid catalog used by tests across packages.
 * Values are illustrative test data, not curated nutrition facts.
 */
export function sampleCatalog(): CatalogInput {
  return {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    sources: [
      {
        id: "test-data",
        name: "Test data",
        url: "https://example.com/test-data",
        licence: "CC0-1.0",
      },
    ],
    muscles: [
      { id: "muscle:pectorals", name: "Pectorals", group: "chest", views: ["front"] },
      { id: "muscle:triceps", name: "Triceps", group: "arms", views: ["back"] },
      { id: "muscle:front-deltoids", name: "Front deltoids", group: "shoulders", views: ["front"] },
    ],
    exercises: [
      {
        id: "ex:barbell-bench-press",
        name: "Barbell Bench Press",
        aliases: ["Bench press", "Flat bench"],
        category: "strength",
        movementPattern: "horizontal-push",
        equipment: ["barbell"],
        level: "beginner",
        mechanic: "compound",
        primaryMuscles: ["muscle:pectorals"],
        secondaryMuscles: ["muscle:triceps", "muscle:front-deltoids"],
        instructions: ["Lie on the bench.", "Lower the bar to mid-chest.", "Press up."],
        images: ["barbell-bench-press/0.jpg", "barbell-bench-press/1.jpg"],
        source: { source: "test-data", id: "bench-1" },
      },
    ],
    foods: [
      {
        id: "food:test:rice-flour",
        name: "Rice flour",
        kind: "ingredient",
        category: "Cereals",
        per100g: { kcal: 366, proteinG: 6, carbsG: 80, fatG: 1.4, fibreG: 2.4 },
        source: { source: "test-data", id: "rice-flour" },
      },
      {
        id: "food:test:coconut-grated",
        name: "Coconut, grated",
        kind: "ingredient",
        category: "Nuts and seeds",
        per100g: { kcal: 354, proteinG: 3.3, carbsG: 15, fatG: 33, fibreG: 9 },
        source: { source: "test-data", id: "coconut" },
      },
      {
        id: "food:test:water",
        name: "Water",
        kind: "ingredient",
        category: "Beverages",
        per100g: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 },
        source: { source: "test-data", id: "water" },
      },
      {
        id: "food:test:puttu",
        name: "Puttu",
        nameMl: "പുട്ട്",
        kind: "dish",
        cuisine: "kerala",
        category: "Breakfast",
        // Computed from recipe:puttu (validation recomputes and compares).
        per100g: { kcal: 239.2, proteinG: 3.59, carbsG: 44.08, fatG: 5.08, fibreG: 2.45 },
        portions: [
          { id: "piece", label: "piece", grams: 90, isDefault: true },
          { id: "cup", label: "cup", grams: 120 },
        ],
        recipe: "recipe:puttu",
        source: { source: "test-data", id: "puttu" },
      },
    ],
    recipes: [
      {
        id: "recipe:puttu",
        food: "food:test:puttu",
        ingredients: [
          { food: "food:test:rice-flour", grams: 200 },
          { food: "food:test:coconut-grated", grams: 50 },
          { food: "food:test:water", grams: 150 },
        ],
        cookedYieldG: 380,
        source: { source: "test-data", id: "puttu-recipe" },
      },
    ],
  };
}
