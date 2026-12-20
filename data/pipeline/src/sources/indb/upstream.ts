/**
 * Indian Nutrient Databank (INDB): 1,014 recipes commonly consumed in India,
 * from Vijayakumar A. et al., Current Developments in Nutrition (2024).
 * https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-
 *
 * Licence: none stated in the repository. The owner approved using it
 * (2026-12-19); revisit before any public/commercial release.
 * Pinned to an exact commit; file SHA-256 verified.
 */
export const SOURCE_ID = "indb";
export const REPO = "lindsayjaacks/Indian-Nutrient-Databank-INDB-";
export const COMMIT = "fbdb62bec519c6e2468582a799fb47e194b42558";
export const XLSX_URL = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/INDB.xlsx`;
export const XLSX_SHA256 = "65f91911de09ebdb4b80c4a3dc3ff372a35420e05444239d8df8a42e8b5b9ecf";

/**
 * Rows whose stated energy and macronutrients disagree by more than this
 * fraction are excluded as unreliable (mostly soups whose macros appear to be
 * for the dry ingredients). Smaller gaps are kept and flagged as warnings.
 */
export const MAX_ENERGY_MACRO_GAP = 0.4;

/**
 * Hand-reviewed recipes whose weight counts cooking water that is drained,
 * not eaten. recipes.xlsx gives the source amount; INDB filled in a guess.
 * (Water kept in the food, such as dough water or rice that absorbs its
 * water, is fine and stays.)
 */
export const DRAINED_WATER: Readonly<Record<string, string>> = {
  // Source: "enough to immerse egg". INDB: 100 ml water + 50 g egg, so
  // 45 kcal per 100 g and a 151 g "egg".
  ASC056: "100 ml boiling water is counted as eaten",
};

/**
 * Ingredient list for every recipe (same commit). Used only to find
 * deep-fried recipes: see `fryingOilGuesses` in transform.ts.
 */
export const RECIPES_XLSX_URL = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/recipes.xlsx`;
export const RECIPES_XLSX_SHA256 =
  "5cc0e914c2660b165f25b539e12e7cfba092379a76504d8f068c0f23f7b64aff";
