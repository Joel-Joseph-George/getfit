import { readFileSync } from "node:fs";
import { validateCatalog } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import {
  aliases,
  displayName,
  energy,
  IfctRow,
  importIfct,
  parseIfctCsv,
  toFood,
} from "./transform.ts";

const csv = readFileSync(
  new URL("../../../test/fixtures/ifct-sample.csv", import.meta.url),
  "utf8",
);
const rows = parseIfctCsv(csv);
const row = (code: string) => IfctRow.parse(rows.find((r) => r["code"] === code));

describe("parseIfctCsv", () => {
  it("keys columns by IFCT short code", () => {
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveProperty("enerc");
    expect(rows[0]).toHaveProperty("choavldf");
  });
});

describe("displayName", () => {
  it.each([
    ["Brinjal-4", "Brinjal (sample 4)"],
    ["Chillies, green-3", "Chillies, green (sample 3)"],
    ["Rice, raw, milled", "Rice, raw, milled"],
    ["Black-eyed pea", "Black-eyed pea"],
  ])("%s → %s", (input, expected) => expect(displayName(input)).toBe(expected));
});

describe("aliases", () => {
  it("strips language tags, splits alternatives and adds the scientific name", () => {
    expect(
      aliases(
        "A. Bengena; Kan. Togari bele, Kash., H. Arhar dal; Mal. Nalla Mathi.",
        "Cajanus cajan",
      ),
    ).toEqual(["Bengena", "Togari bele", "Arhar dal", "Nalla Mathi", "Cajanus cajan"]);
  });
  it("drops notes, labels, duplicates and empty pieces", () => {
    expect(
      aliases(
        "H. Chawal; P. Chawal; Common. Ray-finned fish; [Place of collection: Kolkata]; ;",
        "",
      ),
    ).toEqual(["Chawal"]);
  });
});

describe("energy", () => {
  it("converts kJ to kcal", () => {
    expect(energy(row("A015"))).toEqual({ kcal: 356.4 });
  });
  it("computes energy for oils the source lists as 0 kJ, with a note", () => {
    const e = energy(row("T001"));
    expect(e.kcal).toBe(900);
    expect(e.note).toMatch(/Source lists 0 kJ/);
  });
  it("applies the documented N001 correction", () => {
    const e = energy(row("N001"));
    expect(e.kcal).toBeCloseTo(191.5, 1);
    expect(e.note).toMatch(/twice what its own protein and fat give/);
  });
  it("keeps genuine zero-energy foods at zero", () => {
    expect(energy({ ...row("A015"), enerc: 0, protcnt: 0, choavldf: 0, fatce: 0 })).toEqual({
      kcal: 0,
    });
  });
});

describe("toFood", () => {
  it("maps nutrients with unit conversions", () => {
    expect(toFood(row("L002"))).toMatchObject({
      id: "food:ifct:l002",
      name: "Milk, whole, Cow",
      kind: "ingredient",
      category: "Milk and Milk Products",
      per100g: {
        kcal: 72.9,
        proteinG: 3.26,
        carbsG: 4.94,
        fatG: 4.48,
        fibreG: 0,
        sugarG: 4.89,
        sodiumMg: 25.5,
      },
      source: { source: "ifct2017", id: "L002" },
    });
    expect(toFood(row("L002"))).not.toHaveProperty("notes");
  });
  it("omits optional nutrients that are blank in the source", () => {
    const food = toFood(IfctRow.parse({ ...rows[0], fibtg: "", fsugar: " ", na: "" }));
    expect(food.per100g).not.toHaveProperty("fibreG");
    expect(food.per100g).not.toHaveProperty("sugarG");
    expect(food.per100g).not.toHaveProperty("sodiumMg");
  });
});

describe("IfctRow", () => {
  it.each([
    ["missing energy", { enerc: "" }, "enerc"],
    ["negative protein", { protcnt: "-1" }, "protcnt"],
    ["non-numeric fat", { fatce: "n/a" }, "fatce"],
    ["odd food code", { code: "rice" }, "code"],
  ])("rejects %s", (_, override, field) => {
    const r = IfctRow.safeParse({ ...rows[0], ...override });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([field]);
  });
});

describe("importIfct", () => {
  it("imports the real sample as a valid catalog part with source attribution", () => {
    const { catalog, skipped } = importIfct(csv);
    expect(skipped).toEqual([]);
    expect(catalog.foods).toHaveLength(10);
    expect(catalog.sources[0]).toMatchObject({
      id: "ifct2017",
      version: "@ifct2017/compositions@2.0.9",
    });
    expect(catalog.sources[0]?.licence).toMatch(/^MIT/);
    const result = validateCatalog(catalog);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("skips and reports bad and duplicate rows", () => {
    const [header, first] = csv.split(/\r?\n/);
    const broken = first!.replace(/^A015,/, "Z999,").replace(/,1491,/, ",oops,");
    const { catalog, skipped } = importIfct([header, first, first, broken].join("\n"));
    expect(catalog.foods).toHaveLength(1);
    expect(skipped.map((s) => s.message)).toEqual([
      expect.stringMatching(/duplicate food code/),
      expect.any(String),
    ]);
    expect(skipped[1]?.path).toBe("[2].enerc");
  });
});
