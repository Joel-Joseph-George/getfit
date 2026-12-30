import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileName, SCREENS, startupLinks, THEMES } from "./startup-images.ts";

const publicFile = (name: string) => readFileSync(join(import.meta.dirname, "../public", name));

describe("the iPhone's startup screens", () => {
  it.each(SCREENS.flatMap(([w, h]) => THEMES.map((theme) => [w, h, theme] as const)))(
    "has a picture of exactly %i × %i, %s",
    (width, height, theme) => {
      const png = publicFile(fileName(width, height, theme));
      // A PNG's size is in its first chunk; an iPhone ignores any other size.
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
      expect(png.length).toBeLessThan(60_000);
    },
  );

  it("goes over into a page of the same colour", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
    const html = readFileSync(join(import.meta.dirname, "../index.html"), "utf8");
    for (const color of ["#f6f5f0", "#0b0b0c"]) {
      expect(css).toContain(`--gl-bg: ${color}`);
      expect(html).toContain(`background: ${color}`);
    }
  });

  it("asks for whole points and each file once", () => {
    const links = startupLinks();
    expect(links).toHaveLength(SCREENS.length * 2);
    expect(new Set(links.map((l) => l.attrs!["href"])).size).toBe(links.length);
    for (const { attrs } of links) expect(attrs!["media"]).not.toMatch(/\d\.\d/);
    expect(links.map((l) => l.attrs!["media"])).toContain(
      "(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)",
    );
  });
});
