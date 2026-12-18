import { downloadVerified } from "../../lib/download.ts";
import { readZipTexts } from "../../lib/zip.ts";
import type { UsdaTables } from "./transform.ts";
import type { UsdaDataset } from "./upstream.ts";

/** Downloads one pinned FDC zip, verifies it and returns the tables we use. */
export async function fetchUsdaTables(
  dataset: UsdaDataset,
  options: { fetchImpl?: typeof fetch; sha256?: string } = {},
): Promise<UsdaTables> {
  const zip = await downloadVerified({
    url: dataset.url,
    sha256: options.sha256 ?? dataset.sha256,
    timeoutMs: 120_000,
    attempts: 5,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
  const files = readZipTexts(zip, [
    "food.csv",
    "food_nutrient.csv",
    "food_portion.csv",
    "measure_unit.csv",
    "nutrient.csv",
    dataset.categories.file,
  ]);
  return {
    food: files.get("food.csv")!,
    food_nutrient: files.get("food_nutrient.csv")!,
    food_portion: files.get("food_portion.csv")!,
    measure_unit: files.get("measure_unit.csv")!,
    nutrient: files.get("nutrient.csv")!,
    categories: files.get(dataset.categories.file)!,
  };
}
