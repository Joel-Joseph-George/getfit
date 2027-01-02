import { describe, expect, it } from "vitest";
import { sampleCatalog } from "./fixtures.ts";
import { Catalog, type Food } from "./schema.ts";
import { CatalogSearch, foodTier, normalizeTerm, TIER_BOOST } from "./search.ts";

const base = Catalog.parse(sampleCatalog());
const food = (over: Partial<Food> & Pick<Food, "id" | "name">): Food => ({
  aliases: [],
  kind: "dish",
  category: "Test",
  per100g: { kcal: 100, proteinG: 5, carbsG: 15, fatG: 2 },
  portions: [],
  source: { source: "test-data", id: over.id },
  ...over,
});

// Same name in all three tiers, plus the sample catalog's Kerala puttu.
const foods: Food[] = [
  food({ id: "food:usda:1", name: "Fish curry", cuisine: "world" }),
  food({ id: "food:indb:1", name: "Fish curry", source: { source: "indb", id: "1" } }),
  food({
    id: "food:kerala:meen-curry",
    name: "Meen curry",
    nameMl: "മീൻ കറി",
    aliases: ["Kerala fish curry"],
    cuisine: "kerala",
  }),
  food({ id: "food:usda:2", name: "Crème brûlée", cuisine: "world" }),
  food({ id: "food:ifct:1", name: "Rice puttu", source: { source: "ifct2017", id: "1" } }),
];

function index() {
  const s = new CatalogSearch();
  s.add(base);
  s.add({ foods, exercises: [] });
  return s;
}

describe("foodTier", () => {
  it.each([
    [{ cuisine: "kerala", source: { source: "indb", id: "x" } }, "kerala"],
    [{ source: { source: "ifct2017", id: "x" } }, "indian"],
    [{ source: { source: "indb", id: "x" } }, "indian"],
    [{ source: { source: "usda-fndds", id: "x" } }, "world"],
  ] as const)("%o → %s", (f, tier) => {
    expect(foodTier(f)).toBe(tier);
  });

  it("boosts Kerala over Indian over world", () => {
    expect(TIER_BOOST.kerala).toBeGreaterThan(TIER_BOOST.indian);
    expect(TIER_BOOST.indian).toBeGreaterThan(TIER_BOOST.world);
  });
});

describe("normalizeTerm", () => {
  it("lower-cases and strips Latin accents", () => {
    expect(normalizeTerm("Crème BRÛLÉE")).toBe("creme brulee");
  });

  it("keeps Malayalam vowel signs", () => {
    expect(normalizeTerm("പുട്ട്").normalize("NFC")).toBe("പുട്ട്");
  });
});

describe("CatalogSearch", () => {
  it("indexes foods and exercises once, even when added twice", () => {
    const s = index();
    s.add(base);
    expect(s.size).toBe(base.foods.length + base.exercises.length + foods.length);
  });

  it("puts raw foods before dishes when asked, whatever their tier", () => {
    const s = new CatalogSearch();
    s.add({
      exercises: [],
      foods: [
        food({ id: "food:kerala:chammanthi", name: "Coconut chutney", cuisine: "kerala" }),
        food({ id: "food:usda:3", name: "Coconut meat", kind: "ingredient", cuisine: "world" }),
      ],
    });
    const ids = (rawFirst: boolean) => s.search("coconut", { rawFirst }).map((h) => h.id);
    expect(ids(false)).toEqual(["food:kerala:chammanthi", "food:usda:3"]);
    expect(ids(true)).toEqual(["food:usda:3", "food:kerala:chammanthi"]);
  });

  it("ranks Kerala, then Indian, then world for equal matches", () => {
    const hits = index().search("fish curry", { kind: "food" });
    expect(hits.map((h) => h.tier)).toEqual(["kerala", "indian", "world"]);
    expect(hits[0]!.id).toBe("food:kerala:meen-curry");
  });

  it("puts the Kerala dish first for its own name", () => {
    expect(index().search("puttu")[0]).toMatchObject({ id: "food:test:puttu", tier: "kerala" });
  });

  it("matches Malayalam names", () => {
    expect(
      index()
        .search("പുട്ട്")
        .map((h) => h.id),
    ).toEqual(["food:test:puttu"]);
    expect(index().search("മീൻ")[0]?.id).toBe("food:kerala:meen-curry");
  });

  it("matches aliases, prefixes, typos and accents", () => {
    const s = index();
    expect(s.search("bench press")[0]).toMatchObject({
      id: "ex:barbell-bench-press",
      kind: "exercise",
    });
    expect(s.search("flat bench")[0]?.id).toBe("ex:barbell-bench-press");
    expect(s.search("putu")[0]?.id).toBe("food:test:puttu");
    expect(s.search("coco")[0]?.id).toBe("food:test:coconut-grated");
    expect(s.search("creme brulee")[0]?.id).toBe("food:usda:2");
  });

  it("finds a dish by how it sounds, or by its name in the other language", () => {
    const s = index();
    for (const typed of ["pootu", "putt", "puttum"])
      expect(s.search(typed)[0]?.id, typed).toBe("food:test:puttu");
    for (const typed of ["meencurry", "meenkari", "fish kari", "min curry"])
      expect(s.search(typed)[0]?.id, typed).toBe("food:kerala:meen-curry");
  });

  it("makes room for Kerala pickles among plenty of others with a long a", () => {
    const s = new CatalogSearch();
    const north = [1, 2, 3, 4, 5].map((i) =>
      food({
        id: `food:indb:${i}`,
        name: "Achaar",
        aliases: ["aam achaar", "aam achar"],
        cuisine: "indian",
      }),
    );
    const naranga = food({
      id: "food:kerala:naranga",
      name: "Naranga curry with plenty of other words in its name",
      aliases: ["lime pickle", "lemon pickle", "narangakari", "naranga achar"],
      cuisine: "kerala",
    });
    s.add({ exercises: [], foods: [...north, naranga] });
    const hits = s.search("achaar");
    expect(hits).toHaveLength(6);
    expect(hits[2]?.id).toBe("food:kerala:naranga");
  });

  it("shows both dishes when two are typed together", () => {
    const ids = index()
      .search("puttum meencurry")
      .map((h) => h.id);
    expect(ids).toContain("food:test:puttu");
    expect(ids).toContain("food:kerala:meen-curry");
  });

  it("lists a food once, and keeps what was typed first", () => {
    const ids = index()
      .search("fish curry")
      .map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(index().search("rice puttu")[0]?.id).toBe("food:ifct:1");
  });

  it("filters by kind and limits results", () => {
    const s = index();
    expect(s.search("bench", { kind: "food" })).toEqual([]);
    expect(s.search("curry", { limit: 1 })).toHaveLength(1);
    expect(s.search("curry", { kind: "exercise" })).toEqual([]);
  });

  it("returns hits without a tier for exercises", () => {
    const [hit] = index().search("bench");
    expect(hit).not.toHaveProperty("tier");
    expect(hit?.name).toBe("Barbell Bench Press");
    expect(hit?.score).toBeGreaterThan(0);
  });

  it("returns nothing for an empty or unknown query", () => {
    expect(index().search("")).toEqual([]);
    expect(index().search("zzzzzz")).toEqual([]);
  });
});
