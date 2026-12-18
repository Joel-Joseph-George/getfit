import { sha256Hex } from "@getfit/catalog";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { fetchUsdaTables } from "./fetch.ts";
import { USDA_DATASETS } from "./upstream.ts";

type ResponseBody = ConstructorParameters<typeof Response>[0];
const FNDDS = USDA_DATASETS.find((d) => d.sourceId === "usda-fndds")!;

const files = {
  "food.csv": "f",
  "food_nutrient.csv": "fn",
  "food_portion.csv": "fp",
  "measure_unit.csv": "mu",
  "nutrient.csv": "n",
  "wweia_food_category.csv": "c",
};
const zip = zipSync(
  Object.fromEntries(Object.entries(files).map(([k, v]) => [`Dataset/${k}`, strToU8(v)])),
);
const fetchImpl = (() => Promise.resolve(new Response(zip as ResponseBody))) as typeof fetch;

describe("fetchUsdaTables", () => {
  it("verifies the zip and returns the dataset's tables", async () => {
    await expect(
      fetchUsdaTables(FNDDS, { fetchImpl, sha256: await sha256Hex(zip) }),
    ).resolves.toEqual({
      food: "f",
      food_nutrient: "fn",
      food_portion: "fp",
      measure_unit: "mu",
      nutrient: "n",
      categories: "c",
    });
  });

  it("names the dataset's category table when it is missing", async () => {
    const sr = USDA_DATASETS.find((d) => d.sourceId === "usda-sr-legacy")!;
    await expect(fetchUsdaTables(sr, { fetchImpl, sha256: await sha256Hex(zip) })).rejects.toThrow(
      /missing: food_category.csv/,
    );
  });

  it("all pinned datasets are https URLs with SHA-256 checksums", () => {
    for (const d of USDA_DATASETS) {
      expect(d.url).toMatch(/^https:\/\/fdc\.nal\.usda\.gov\/fdc-datasets\/.+\.zip$/);
      expect(d.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
