import { describe, expect, it } from "vitest";
import { gz, tar } from "../../test/tar.ts";
import { extractFromTarGz } from "./tar.ts";

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe("extractFromTarGz", () => {
  it("extracts a file after other entries and directories", () => {
    const archive = gz(
      tar([
        { name: "package/", type: "5" },
        { name: "package/README.md", body: "x".repeat(700) },
        { name: "package/index.csv", body: "a,b\n1,2\n" },
      ]),
    );
    expect(text(extractFromTarGz(archive, "package/index.csv"))).toBe("a,b\n1,2\n");
  });

  it("joins the ustar prefix field", () => {
    const archive = gz(tar([{ prefix: "very/long", name: "path.txt", body: "ok" }]));
    expect(text(extractFromTarGz(archive, "very/long/path.txt"))).toBe("ok");
  });

  it("handles empty files", () => {
    expect(extractFromTarGz(gz(tar([{ name: "empty" }])), "empty")).toHaveLength(0);
  });

  it("reports a missing file", () => {
    expect(() => extractFromTarGz(gz(tar([{ name: "a", body: "1" }])), "b")).toThrow(
      /"b" not found/,
    );
  });

  it("rejects non-gzip input", () => {
    expect(() => extractFromTarGz(new TextEncoder().encode("plain text"), "x")).toThrow(
      /not a gzip archive/,
    );
  });

  it("rejects a truncated entry", () => {
    const t = tar([{ name: "big", body: "y".repeat(600) }]);
    expect(() => extractFromTarGz(gz(t.subarray(0, 700)), "big")).toThrow(
      /truncated tar entry "big"/,
    );
  });

  it("rejects a corrupt size field", () => {
    expect(() => extractFromTarGz(gz(tar([{ name: "bad", size: "zzzzzzzzzzz" }])), "bad")).toThrow(
      /corrupt tar header/,
    );
  });
});
