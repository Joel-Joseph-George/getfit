import { CATALOG_SCHEMA_VERSION, type Catalog, type Food } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import {
  explainKcalGap,
  OUTLIER_REASONS,
  REASONS,
  renderReport,
  reportProblems,
  REVIEWED_KCAL,
  spotCheck,
} from "./report.ts";

type FoodOverrides = Partial<Omit<Food, "per100g">> & { per100g?: Partial<Food["per100g"]> };

const food = (over: FoodOverrides = {}): Food => ({
  id: "food:test:x",
  name: "Test food",
  aliases: [],
  kind: "ingredient",
  category: "Test",
  portions: [],
  source: { source: "usda-test", id: "x" },
  ...over,
  per100g: { kcal: 100, proteinG: 5, carbsG: 15, fatG: 2, ...over.per100g },
});

const catalogOf = (foods: Food[]): Catalog => ({
  schemaVersion: CATALOG_SCHEMA_VERSION,
  sources: [],
  muscles: [],
  exercises: [],
  foods,
  recipes: [],
});

describe("explainKcalGap", () => {
  it.each([
    [
      "vinegar",
      { name: "Vinegar, cider", per100g: { kcal: 21, proteinG: 0, carbsG: 0.9, fatG: 0 } },
      REASONS.organicAcid,
    ],
    [
      "spirits",
      { name: "Whiskey", per100g: { kcal: 250, proteinG: 0, carbsG: 0, fatG: 0 } },
      REASONS.alcohol,
    ],
    [
      "cocktail category",
      {
        name: "Mojito",
        category: "Liquor and cocktails",
        per100g: { kcal: 150, carbsG: 10, proteinG: 0, fatG: 0 },
      },
      REASONS.alcohol,
    ],
    [
      "sweetener",
      { name: "Sweetener, sorbitol", per100g: { kcal: 260, carbsG: 100, proteinG: 0, fatG: 0 } },
      REASONS.sweetener,
    ],
    [
      "seaweed",
      { name: "Seaweed, kelp, dried", per100g: { kcal: 250, carbsG: 30, proteinG: 10, fatG: 1 } },
      REASONS.seaweed,
    ],
    [
      "pectin",
      { name: "Pectin, liquid", per100g: { kcal: 11, proteinG: 0, carbsG: 0, fatG: 0 } },
      REASONS.solubleFibre,
    ],
    [
      "baking powder",
      {
        name: "Leavening agents, baking powder",
        per100g: { kcal: 53, carbsG: 27.5, proteinG: 0, fatG: 0 },
      },
      REASONS.mineral,
    ],
    [
      "fibre at 4 kcal/g",
      {
        name: "Rose hips",
        per100g: { kcal: 162, proteinG: 1.6, carbsG: 14.4, fatG: 0.3, fibreG: 24 },
      },
      REASONS.fibreAt4,
    ],
    [
      "low energy",
      { name: "Lettuce", per100g: { kcal: 14.5, proteinG: 1, carbsG: 3.3, fatG: 0 } },
      REASONS.lowEnergy,
    ],
    [
      "INDB ≤ 40%",
      {
        name: "Soup",
        source: { source: "indb", id: "x" },
        per100g: { kcal: 100, proteinG: 5, carbsG: 20, fatG: 6 },
      },
      REASONS.indb,
    ],
    [
      "USDA ≤ 35%",
      { name: "Something", per100g: { kcal: 100, proteinG: 5, carbsG: 20, fatG: 3 } },
      REASONS.usda,
    ],
    [
      "IFCT",
      {
        name: "Crab",
        source: { source: "ifct2017", id: "x" },
        per100g: { kcal: 82, proteinG: 11, carbsG: 2, fatG: 1 },
      },
      REASONS.ifct,
    ],
  ] as const)("%s", (_label, over, reason) => {
    expect(explainKcalGap(food(over))).toBe(reason);
  });

  it("uses the hand-reviewed list", () => {
    const [id, reason] = Object.entries(REVIEWED_KCAL)[0]!;
    expect(
      explainKcalGap(food({ id, per100g: { kcal: 999, proteinG: 0, carbsG: 0, fatG: 0 } })),
    ).toBe(reason);
  });

  it.each([
    ["USDA gap over 35%", { per100g: { kcal: 300, proteinG: 5, carbsG: 20, fatG: 3 } }],
    ["IFCT gap over 60%", { source: { source: "ifct2017", id: "x" }, per100g: { kcal: 500 } }],
    ["unknown source", { source: { source: "getfit-kerala", id: "x" }, per100g: { kcal: 300 } }],
    ["no macros", { per100g: { kcal: 300, proteinG: 0, carbsG: 0, fatG: 0 } }],
  ] as const)("leaves %s unexplained", (_label, over) => {
    expect(explainKcalGap(food(over))).toBeUndefined();
  });
});

describe("spotCheck", () => {
  const ok = food({ id: "food:test:ok", per100g: { kcal: 98 } });
  const vinegar = food({
    id: "food:test:vinegar",
    name: "Vinegar",
    per100g: { kcal: 21, proteinG: 0, carbsG: 0.9, fatG: 0 },
  });
  const gin = food({
    id: "food:test:gin",
    name: "Gin",
    per100g: { kcal: 263, proteinG: 0, carbsG: 0, fatG: 0 },
  });
  const mystery = food({
    id: "food:test:mystery",
    source: { source: "local", id: "m" },
    per100g: { kcal: 300 },
  });
  const empty = food({
    id: "food:test:empty",
    name: "Air",
    source: { source: "local", id: "e" },
    per100g: { kcal: 5, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 1, sugarG: 0, sodiumMg: 0 },
  });
  const fat = food({
    id: "food:test:fat",
    per100g: { kcal: 950, proteinG: 0, carbsG: 0, fatG: 100 },
  });
  const salty = food({ id: "food:test:salty", per100g: { kcal: 118, sodiumMg: 50_000 } });
  const portion = (source: string, id: string, label = "bowl") =>
    food({
      id,
      source: { source, id },
      per100g: { kcal: 500, proteinG: 10, carbsG: 50, fatG: 28 },
      portions: [{ id: label, label, grams: 800, isDefault: true }],
    });
  const report = spotCheck(
    catalogOf([
      ok,
      vinegar,
      gin,
      mystery,
      empty,
      fat,
      salty,
      portion("usda-x", "food:usda:p"),
      portion("indb", "food:indb:p"),
      portion("indb", "food:indb:cake", "cake"),
      portion("local", "food:test:p"),
    ]),
  );

  it("lists every kcal-vs-macros exception with its reason", () => {
    const byId = Object.fromEntries(report.kcalExceptions.map((e) => [e.id, e]));
    expect(byId["food:test:vinegar"]).toMatchObject({
      reason: REASONS.organicAcid,
      kcal: 21,
      implied: 3.6,
    });
    expect(byId["food:test:gin"]?.reason).toBe(REASONS.alcohol);
    expect(byId["food:test:mystery"]?.reason).toBeUndefined();
    expect(byId["food:test:ok"]).toBeUndefined();
  });

  it("lists foods with energy but no macros", () => {
    expect(report.missingMacros.map((e) => [e.id, e.reason])).toEqual([
      ["food:test:gin", REASONS.alcohol],
      ["food:test:empty", undefined],
    ]);
  });

  it("flags impossible values and huge default servings", () => {
    expect(report.outliers.map((o) => [o.id, o.reason])).toEqual([
      ["food:test:fat", undefined],
      ["food:test:salty", undefined],
      ["food:usda:p", OUTLIER_REASONS.usdaPortion],
      ["food:indb:p", undefined],
      ["food:indb:cake", OUTLIER_REASONS.indbWholeItem],
      ["food:test:p", undefined],
    ]);
    expect(report.outliers[0]!.problem).toBe("950 kcal per 100 g is more than pure fat");
    expect(report.outliers[2]!.problem).toBe('default portion "bowl" (800 g) is 4000 kcal');
  });

  it("counts missing optional nutrients per source", () => {
    expect(report.coverage.find((c) => c.source === "local")).toEqual({
      source: "local",
      foods: 3,
      noFibre: 2,
      noSugar: 2,
      noSodium: 2,
      noPortions: 2,
    });
    expect(report.coverage.map((c) => c.source)).toEqual(["indb", "local", "usda-test", "usda-x"]);
  });

  it("fails the build only for unexplained rows", () => {
    const problems = reportProblems(report);
    expect(problems).toHaveLength(6);
    expect(problems.join("\n")).toMatch(/food:test:mystery.*unexplained/);
    expect(problems.join("\n")).toMatch(/food:test:empty.*no macros/);
    expect(problems.join("\n")).toMatch(/food:test:salty.*more than table salt/);
    expect(problems.join("\n")).not.toMatch(/food:usda:p|food:indb:cake|vinegar/);
    expect(problems.join("\n")).toMatch(/food:indb:p .*default portion "bowl"/);
  });

  it("renders a deterministic Markdown report", () => {
    const md = renderReport(report, { version: 4 });
    expect(md).toBe(renderReport(report, { version: 4 }));
    expect(md).toMatch(/^# Catalog spot-check report \(bundle v4\)\n/);
    expect(md).toContain("| local | 3 | 2 | 2 | 2 | 2 |");
    expect(md).toContain(`### ${REASONS.organicAcid} (1)`);
    expect(md).toContain("### UNEXPLAINED");
    expect(md).toContain("- `food:test:empty` Air — UNEXPLAINED");
    expect(md.endsWith("\n")).toBe(true);
  });

  it("says None for empty sections", () => {
    const md = renderReport(spotCheck(catalogOf([ok])), { version: 1 });
    expect(md.match(/^None\.$/gm)).toHaveLength(3);
  });
});

describe("renderReport escaping", () => {
  it("escapes backslashes and pipes in table cells", () => {
    const odd = food({
      id: "food:test:odd",
      name: "A | B \\ C",
      per100g: { kcal: 300 },
      source: { source: "local", id: "o" },
    });
    expect(renderReport(spotCheck(catalogOf([odd])), { version: 1 })).toContain(
      "| `food:test:odd` A \\| B \\\\ C | local | 300 |",
    );
  });
});
