import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Plugin } from "vite";

const CATALOG = join(import.meta.dirname, "../../../data/catalog");

/**
 * `pnpm dev` answers /catalog/ with the real food and exercise data, so the app can be
 * tried on a phone as it is live. Make the files first with `pnpm catalog:build`.
 */
export function serveCatalog(): Plugin {
  return {
    name: "gritleaf-catalog",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/catalog", (req, res) => {
        const file = basename(new URL(req.url ?? "/", "http://dev").pathname);
        readFile(join(CATALOG, file === "manifest.json" ? file : `dist/${file}`)).then(
          (json) => res.setHeader("Content-Type", "application/json").end(json),
          () => {
            res.statusCode = 404;
            res.end("No catalog here: run `pnpm catalog:build`.");
          },
        );
      });
    },
  };
}
