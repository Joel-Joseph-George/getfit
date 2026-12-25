import { sha256Hex } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { fetchIndbRecipesSheet, fetchIndbSheet } from "./fetch.ts";

type ResponseBody = ConstructorParameters<typeof Response>[0];
const bytes = new TextEncoder().encode("fake xlsx");
const fetchImpl = (() => Promise.resolve(new Response(bytes as ResponseBody))) as typeof fetch;

describe("fetchIndbSheet", () => {
  it("verifies the download and returns the first sheet", async () => {
    const data = [["food_code"], ["ASC001"]];
    const sheet = await fetchIndbSheet({
      fetchImpl,
      sha256: await sha256Hex(bytes),
      read: (b) => {
        expect(b.toString()).toBe("fake xlsx");
        return Promise.resolve([{ sheet: "Nutrient Data", data }]);
      },
    });
    expect(sheet).toEqual(data);
  });

  it("fails on a workbook with no sheets", async () => {
    await expect(
      fetchIndbSheet({
        fetchImpl,
        sha256: await sha256Hex(bytes),
        read: () => Promise.resolve([]),
      }),
    ).rejects.toThrow(/INDB.xlsx has no sheets/);
  });

  it("refuses a file that doesn't match the pinned checksum", async () => {
    await expect(fetchIndbSheet({ fetchImpl, attempts: 1 })).rejects.toThrow(/checksum mismatch/);
  });

  it("fetches the recipes workbook from its own pinned URL", async () => {
    const urls: string[] = [];
    const recording = ((url: string) => {
      urls.push(url);
      return Promise.resolve(new Response(bytes as ResponseBody));
    }) as typeof fetch;
    const data = [["recipe_code"], ["ASC001"]];
    const sheet = await fetchIndbRecipesSheet({
      fetchImpl: recording,
      sha256: await sha256Hex(bytes),
      read: () => Promise.resolve([{ sheet: "Sheet1", data }]),
    });
    expect(sheet).toEqual(data);
    expect(urls[0]).toMatch(/\/[0-9a-f]{40}\/recipes\.xlsx$/);
  });

  it("refuses a recipes file that doesn't match the pinned checksum", async () => {
    await expect(fetchIndbRecipesSheet({ fetchImpl, attempts: 1 })).rejects.toThrow(
      /checksum mismatch/,
    );
  });
});
