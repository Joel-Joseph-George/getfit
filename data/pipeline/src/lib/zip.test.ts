import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readZipTexts } from "./zip.ts";

const zip = zipSync({
  "Dataset_2026/food.csv": strToU8("a,b\n"),
  "Dataset_2026/other.csv": strToU8("ignored"),
  "nutrient.csv": strToU8("ü"),
});

describe("readZipTexts", () => {
  it("extracts files by base name, inside folders or not, as UTF-8", () => {
    const files = readZipTexts(zip, ["food.csv", "nutrient.csv"]);
    expect([...files.keys()].sort()).toEqual(["food.csv", "nutrient.csv"]);
    expect(files.get("food.csv")).toBe("a,b\n");
    expect(files.get("nutrient.csv")).toBe("ü");
  });
  it("reports every missing file", () => {
    expect(() => readZipTexts(zip, ["food.csv", "x.csv", "y.csv"])).toThrow(
      "zip is missing: x.csv, y.csv",
    );
  });
  it("rejects data that isn't a zip", () => {
    expect(() => readZipTexts(strToU8("<html>maintenance</html>"), ["food.csv"])).toThrow(
      /not a readable zip/,
    );
  });
});
