import { describe, expect, it, vi } from "vitest";
import { toCsv } from "./csv.ts";
import { download } from "./download.ts";
import { crc32, zip } from "./zip.ts";

describe("toCsv", () => {
  const lines = (rows: object[]) => toCsv(rows).replace("\uFEFF", "").trimEnd().split("\r\n");

  it("flattens nested values and fills in missing columns", () => {
    expect(
      lines([
        { id: "a", n: { kcal: 10 }, tags: ["x"] },
        { id: "b", extra: true },
      ]),
    ).toEqual(["id,n.kcal,tags,extra", 'a,10,"[""x""]",', "b,,,true"]);
  });
  it("quotes commas, quotes and line breaks", () => {
    expect(lines([{ a: 'Rice, "red"' }])).toEqual(["a", '"Rice, ""red"""']);
    expect(toCsv([{ a: "one\ntwo" }])).toContain('"one\ntwo"');
  });
  it("disarms text a spreadsheet would run, but leaves numbers alone", () => {
    expect(lines([{ a: "=1+1", b: "@x", c: -5 }])).toEqual(["a,b,c", "'=1+1,'@x,-5"]);
  });
  it("starts with a UTF-8 mark so Malayalam opens correctly", () => {
    expect(toCsv([{ a: "ചോറ്" }]).startsWith("\uFEFFa\r\nചോറ്")).toBe(true);
  });
});

describe("zip", () => {
  it("computes the standard checksum", () => {
    // The check value every CRC-32 implementation publishes.
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("points each directory entry at its file", async () => {
    const blob = zip({ "a.csv": "one", "b.csv": "ചോറ്" }, new Date(2026, 11, 25, 9, 30, 10));
    const view = new DataView(await blob.arrayBuffer());
    const end = view.byteLength - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    let entry = view.getUint32(end + 16, true);
    for (const [name, text] of [
      ["a.csv", "one"],
      ["b.csv", "ചോറ്"],
    ] as const) {
      expect(view.getUint32(entry, true)).toBe(0x02014b50);
      const file = view.getUint32(entry + 42, true);
      const size = view.getUint32(entry + 24, true);
      expect(view.getUint32(file, true)).toBe(0x04034b50);
      const read = (at: number, n: number) =>
        new TextDecoder().decode(new Uint8Array(view.buffer, at, n));
      expect(read(file + 30, 5)).toBe(name);
      expect(read(file + 35, size)).toBe(text);
      entry += 46 + 5;
    }
    expect(entry).toBe(end);
  });
});

it("download clicks a named link, then frees the file", () => {
  vi.useFakeTimers();
  const create = vi.fn(() => "blob:x");
  const revoke = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect([this.download, this.href]).toEqual(["x.json", "blob:x"]);
  });
  download(new Blob(["{}"]), "x.json");
  expect(click).toHaveBeenCalledOnce();
  expect(document.querySelector("a")).toBeNull();
  vi.runAllTimers();
  expect(revoke).toHaveBeenCalledWith("blob:x");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
