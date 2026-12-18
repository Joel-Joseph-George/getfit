/**
 * USDA FoodData Central (https://fdc.nal.usda.gov). Public domain (CC0 1.0).
 * Each dataset is a dated, immutable zip; SHA-256 pinned.
 */
const BASE = "https://fdc.nal.usda.gov/fdc-datasets";

export interface UsdaDataset {
  /** Catalog source id and part file name. */
  sourceId: string;
  name: string;
  release: string;
  url: string;
  sha256: string;
  /** Rows of food.csv to import (other rows are lab samples etc.). */
  dataType: string;
  /**
   * How food_nutrient.csv names nutrients: by FDC `id` (1003…) or by the
   * legacy `nbr` (203…), translated through nutrient.csv.
   */
  nutrientKey: "id" | "nbr";
  /** Category table inside the zip and its id/description columns. */
  categories: { file: string; id: string; description: string };
}

export const USDA_DATASETS: readonly UsdaDataset[] = [
  {
    sourceId: "usda-sr-legacy",
    name: "USDA FoodData Central — SR Legacy",
    release: "2018-04",
    url: `${BASE}/FoodData_Central_sr_legacy_food_csv_2018-04.zip`,
    sha256: "b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0",
    dataType: "sr_legacy_food",
    nutrientKey: "id",
    categories: { file: "food_category.csv", id: "id", description: "description" },
  },
  {
    sourceId: "usda-foundation",
    name: "USDA FoodData Central — Foundation Foods",
    release: "2026-10-29",
    url: `${BASE}/FoodData_Central_foundation_food_csv_2026-10-29.zip`,
    sha256: "c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a",
    dataType: "foundation_food",
    nutrientKey: "id",
    categories: { file: "food_category.csv", id: "id", description: "description" },
  },
  {
    sourceId: "usda-fndds",
    name: "USDA FoodData Central — FNDDS (survey foods and dishes)",
    release: "2024-10-31",
    url: `${BASE}/FoodData_Central_survey_food_csv_2024-10-31.zip`,
    sha256: "5ccc25ec2777a8982fbb61378a42f415316173eb11e48c9a8ba4cb19f5a4f29c",
    dataType: "survey_fndds_food",
    nutrientKey: "nbr",
    categories: {
      file: "wweia_food_category.csv",
      id: "wweia_food_category",
      description: "wweia_food_category_description",
    },
  },
];

/** FDC nutrient ids we read. */
export const NUTRIENT = {
  energyKcal: "1008",
  energyAtwaterSpecific: "2048",
  energyAtwaterGeneral: "2047",
  protein: "1003",
  fat: "1004",
  fatNlea: "1085",
  carbsByDifference: "1005",
  carbsBySummation: "1050",
  fibre: "1079",
  sugars: "2000",
  sugarsNlea: "1063",
  sodium: "1093",
} as const;

export const WANTED_NUTRIENTS: ReadonlySet<string> = new Set(Object.values(NUTRIENT));
