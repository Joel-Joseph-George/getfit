import { Catalog, CatalogSearch } from "@getfit/catalog";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import { describe, expect, it } from "vitest";
import type { CustomExercise } from "./db.ts";
import {
  EQUIPMENT,
  ExerciseLibrary,
  filterExercises,
  fromCatalog,
  fromCustom,
  label,
} from "./exercises.ts";

const BASE = "https://img.example.com/exercises/";

/** The fixture catalog plus a back exercise, with an image base on the source. */
function catalog(): Catalog {
  const c = Catalog.parse(sampleCatalog());
  c.sources[0]!.assetBaseUrl = BASE;
  c.muscles.push({ id: "muscle:lats", name: "Lats", group: "back", views: ["back"] });
  c.exercises.push({
    ...c.exercises[0]!,
    id: "ex:pull-up",
    name: "Pull-up",
    aliases: [],
    equipment: ["bodyweight"],
    level: "intermediate",
    primaryMuscles: ["muscle:lats"],
    secondaryMuscles: [],
    images: [],
    source: { source: "test-data", id: "pull-1" },
  });
  return c;
}

function setup() {
  const c = catalog();
  const library = new ExerciseLibrary();
  library.add(c);
  const search = new CatalogSearch();
  search.add(c);
  return { library, search };
}

const custom = (fields: Partial<CustomExercise> = {}): CustomExercise => ({
  id: "c1",
  user_id: "local",
  created_at: "",
  updated_at: "",
  deleted: false,
  name: "Bench dips",
  equipment: ["bodyweight"],
  primary_muscles: ["muscle:triceps"],
  secondary_muscles: [],
  instructions: ["Dip."],
  ...fields,
});

describe("label", () => {
  it("turns ids into words", () => {
    expect(label("ez-bar")).toBe("EZ bar");
    expect(label("smith-machine")).toBe("Smith machine");
    expect(label("beginner")).toBe("Beginner");
    expect(EQUIPMENT).toContain("barbell");
  });
});

describe("fromCatalog / fromCustom", () => {
  it("resolves images against the source's base URL, or drops them without one", () => {
    const e = catalog().exercises[0]!;
    expect(fromCatalog(e, BASE).images).toEqual([
      `${BASE}barbell-bench-press/0.jpg`,
      `${BASE}barbell-bench-press/1.jpg`,
    ]);
    // A folder of the site that serves the app.
    expect(fromCatalog(e, "/exercise-photos/v1/").images[0]).toBe(
      `${window.location.origin}/exercise-photos/v1/barbell-bench-press/0.jpg`,
    );
    expect(fromCatalog(e).images).toEqual([]);
    expect(fromCatalog(e).mechanic).toBe("compound");
    expect(fromCatalog({ ...e, mechanic: undefined }).mechanic).toBeUndefined();
  });

  it("maps a custom row", () => {
    expect(fromCustom(custom({ level: "expert" }))).toMatchObject({
      id: "c1",
      custom: true,
      level: "expert",
      primaryMuscles: ["muscle:triceps"],
      images: [],
    });
    expect(fromCustom(custom()).level).toBeUndefined();
  });
});

describe("ExerciseLibrary", () => {
  it("holds exercises and muscles A–Z", () => {
    const { library } = setup();
    expect(library.all().map((e) => e.name)).toEqual(["Barbell Bench Press", "Pull-up"]);
    expect(library.get("ex:pull-up")?.level).toBe("intermediate");
    expect(library.get("ex:nope")).toBeUndefined();
    expect(library.muscles()[0]!.name).toBe("Front deltoids");
    expect(library.muscle("muscle:lats")?.group).toBe("back");
    expect(library.muscleNames()["muscle:pectorals"]).toBe("Pectorals");
  });
});

describe("filterExercises", () => {
  it("lists everything A–Z, custom included, without a query", () => {
    const { library, search } = setup();
    const names = filterExercises(library, [fromCustom(custom())], {}, search).map((e) => e.name);
    expect(names).toEqual(["Barbell Bench Press", "Bench dips", "Pull-up"]);
  });

  it("searches catalog exercises (typos too) and custom names", () => {
    const { library, search } = setup();
    const own = [fromCustom(custom())];
    expect(filterExercises(library, own, { query: "pull" }, search).map((e) => e.id)).toEqual([
      "ex:pull-up",
    ]);
    expect(filterExercises(library, own, { query: "flat bench" }, search)[0]!.id).toBe(
      "ex:barbell-bench-press",
    );
    expect(filterExercises(library, own, { query: "bench" }, search).map((e) => e.id)).toEqual([
      "c1",
      "ex:barbell-bench-press",
    ]);
    expect(filterExercises(library, own, { query: "dips" }).map((e) => e.id)).toEqual(["c1"]);
  });

  it("puts names with the exact words typed first", () => {
    const library = new ExerciseLibrary();
    const search = new CatalogSearch();
    const { exercises, ...rest } = Catalog.parse(sampleCatalog());
    const named = (id: string, name: string) => ({ ...exercises[0]!, id, name, aliases: [] });
    const catalog = {
      ...rest,
      exercises: [
        named("a", "Barbell Guillotine Bench Press"),
        named("b", "Decline Barbell Bench Press"),
        named("c", "Barbell Bench Press - Medium Grip"),
      ],
    };
    library.add(catalog);
    search.add(catalog);
    const found = filterExercises(library, [], { query: " Barbell bench " }, search);
    expect(found.map((e) => e.id)).toEqual(["c", "b", "a"]);
  });

  it("puts exercises done lately first, then common ones", () => {
    const library = new ExerciseLibrary();
    const search = new CatalogSearch();
    const { exercises, ...rest } = Catalog.parse(sampleCatalog());
    const named = (id: string, name: string) => ({ ...exercises[0]!, id, name, aliases: [] });
    const catalog = {
      ...rest,
      exercises: [
        named("ex:bench-jump", "Bench Jump"),
        named("ex:barbell-bench-press-medium-grip", "Barbell Bench Press"),
        named("ex:smith-machine-bench-press", "Smith Machine Bench Press"),
        named("ex:band-assisted-pull-up", "Band Assisted Pull-Up"),
        named("ex:pullups", "Pullups"),
      ],
    };
    library.add(catalog);
    search.add(catalog);
    const ids = (filter: Parameters<typeof filterExercises>[2]) =>
      filterExercises(library, [], filter, search).map((e) => e.id.slice(3));
    const press = "barbell-bench-press-medium-grip";
    expect(ids({ query: "bench" })).toEqual([press, "smith-machine-bench-press", "bench-jump"]);
    const recent = ["ex:bench-jump"];
    expect(ids({ query: "bench", recent })[0]).toBe("bench-jump");
    expect(ids({ query: "pull up" })).toEqual(["pullups", "band-assisted-pull-up"]);
    // The picker's list without a search; the library page passes no recent ones: A–Z.
    expect(ids({ recent: [] }).slice(0, 2)).toEqual([press, "pullups"]);
    expect(ids({})[0]).toBe("band-assisted-pull-up");
  });

  it("filters by muscle group, equipment and level", () => {
    const { library, search } = setup();
    const own = [fromCustom(custom())];
    const ids = (f: Parameters<typeof filterExercises>[2]) =>
      filterExercises(library, own, f, search).map((e) => e.id);
    expect(ids({ group: "back" })).toEqual(["ex:pull-up"]);
    expect(ids({ group: "arms" })).toEqual(["c1"]);
    expect(ids({ equipment: "bodyweight" })).toEqual(["c1", "ex:pull-up"]);
    expect(ids({ level: "beginner" })).toEqual(["ex:barbell-bench-press"]);
    expect(ids({ query: "bench", equipment: "barbell" })).toEqual(["ex:barbell-bench-press"]);
    expect(ids({ group: "legs" })).toEqual([]);
  });
});
