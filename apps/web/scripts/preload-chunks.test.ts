import { describe, expect, it } from "vitest";
import { preloadChunks, preloadTags } from "./preload-chunks.ts";

const chunk = (fileName: string, source: string, imports: string[] = [], isEntry = false) => ({
  type: "chunk",
  fileName,
  moduleIds: [`/app/src/${source}`],
  imports,
  isEntry,
});
const bundle = {
  index: chunk("assets/index.js", "main.tsx", [], true),
  gym: chunk("assets/gym.js", "routes/gym-home.tsx", ["assets/index.js", "assets/repo.js"]),
  repo: chunk("assets/repo.js", "data/repo.ts", ["assets/index.js", "assets/uuid.js"]),
  uuid: chunk("assets/uuid.js", "data/uuid.ts", ["assets/repo.js"]),
  other: chunk("assets/profile.js", "routes/profile.tsx", ["assets/repo.js"]),
  font: { type: "asset", fileName: "assets/font.woff2" },
};
const hrefs = (sources: string[]) => preloadTags(bundle, sources).map((t) => t.attrs?.["href"]);

describe("preloadTags", () => {
  it("preloads the file's chunk and all it imports, once each, without the entry", () => {
    expect(hrefs(["src/routes/gym-home.tsx"])).toEqual([
      "/assets/gym.js",
      "/assets/repo.js",
      "/assets/uuid.js",
    ]);
    expect(hrefs(["src/routes/gym-home.tsx", "src/routes/profile.tsx"])).toHaveLength(4);
    expect(preloadTags(bundle, ["src/data/repo.ts"])[0]).toEqual({
      tag: "link",
      attrs: { rel: "modulepreload", crossorigin: true, href: "/assets/repo.js" },
      injectTo: "head",
    });
  });

  it("fails the build when a file isn't in any chunk", () => {
    const { handler } = preloadChunks(["src/routes/gone.tsx"]).transformIndexHtml as {
      handler: (html: string, ctx: { bundle?: unknown }) => unknown;
    };
    expect(() => handler("", { bundle })).toThrow("No built chunk contains src/routes/gone.tsx");
    expect(() => handler("", {})).toThrow("No built chunk contains");
  });
});
