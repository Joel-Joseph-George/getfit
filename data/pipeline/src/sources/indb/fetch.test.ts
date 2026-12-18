import { sha256Hex } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { fetchIndbSheet } from "./fetch.ts";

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
    ).rejects.toThrow(/no sheets/);
  });

  it("refuses a file that doesn't match the pinned checksum", async () => {
    await expect(fetchIndbSheet({ fetchImpl })).rejects.toThrow(/checksum mismatch/);
  });
});
