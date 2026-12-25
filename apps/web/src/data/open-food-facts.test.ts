import { afterEach, describe, expect, it, vi } from "vitest";
import { lookUpBarcode, readBarcode } from "./open-food-facts.ts";

const CODE = "3017620422003";
let asked: string[] = [];
const answer = (status: number, body: unknown) => {
  asked = [];
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
};
afterEach(() => vi.unstubAllGlobals());

describe("readBarcode", () => {
  it.each([
    ["3017620422003", "3017620422003"],
    [" 3 017620-422003 ", "3017620422003"],
    ["96385074", "96385074"],
    // American codes have 12 digits: the same number without its leading 0.
    ["012345678905", "0012345678905"],
  ])("takes %s", (typed, code) => expect(readBarcode(typed)).toBe(code));

  it.each(["", "3017620422004", "301762042200", "123", "30176204220o3", "https://example.com"])(
    "refuses %j",
    (typed) => expect(readBarcode(typed)).toBeUndefined(),
  );
});

describe("lookUpBarcode", () => {
  it("makes a draft from the values as sold", async () => {
    answer(200, {
      status: "success",
      product: {
        product_name: " Milk\n Chocolate",
        brands: "Amul, Gujarat",
        serving_quantity: "20",
        serving_quantity_unit: "g",
        nutriments: {
          "energy-kcal_100g": 539,
          energy_100g: 2252,
          proteins_100g: "6.3",
          carbohydrates_100g: 57.5,
          fat_100g: 30.9,
          fiber_100g: 0,
        },
      },
    });
    expect(await lookUpBarcode(CODE)).toEqual({
      barcode: CODE,
      name: "Amul Milk Chocolate",
      values: { kcal: 539, protein_g: 6.3, carbs_g: 57.5, fat_g: 30.9, fibre_g: 0 },
      portion: { label: "serving", grams: 20 },
      from: "open-food-facts",
    });
    expect(asked[0]).toContain(`/product/${CODE}?fields=`);
  });

  it("leaves out what's missing or broken, and doesn't repeat the brand", async () => {
    answer(200, {
      product: {
        product_name: "Nutella",
        brands: "nutella",
        serving_quantity: 0,
        product_quantity_unit: "ml",
        nutriments: { "energy-kcal_100g": 40, proteins_100g: -1, fat_100g: "", fiber_100g: null },
      },
    });
    expect(await lookUpBarcode(CODE)).toEqual({
      barcode: CODE,
      name: "Nutella",
      values: { kcal: 40 },
      liquid: true,
      from: "open-food-facts",
    });
  });

  it("doesn't take the values of the cooked dish for the packet's", async () => {
    answer(200, {
      product: { product_name: "Noodles", nutriments: { "energy-kcal_prepared_100g": 384 } },
    });
    expect(await lookUpBarcode(CODE)).toMatchObject({ values: {}, from: "no-numbers" });
  });

  it("knows an unknown food from a failure", async () => {
    const unknown = { barcode: CODE, name: "", values: {}, from: "unknown" };
    answer(404, { status: "failure" });
    expect(await lookUpBarcode(CODE)).toEqual(unknown);
    answer(200, { product: null });
    expect(await lookUpBarcode(CODE)).toEqual(unknown);
    for (const status of [429, 503]) {
      answer(status, {});
      await expect(lookUpBarcode(CODE)).rejects.toThrow(String(status));
    }
  });
});
