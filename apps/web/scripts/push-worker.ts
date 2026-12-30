import { createHash } from "node:crypto";
import { join } from "node:path";
import { build, type Plugin, type Rollup } from "vite";

const ENTRY = join(import.meta.dirname, "../src/push/entry.ts");

/** src/push as one plain script, which the generated service worker can load. */
export async function pushWorker(): Promise<{ file: string; plugin: Plugin }> {
  const built = (await build({
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    build: { write: false, lib: { entry: ENTRY, formats: ["iife"], name: "gritleafPush" } },
  })) as Rollup.RollupOutput[];
  const { code } = built[0]!.output[0];
  // A browser may keep an old copy of a file with the same name.
  const file = `assets/push-${createHash("sha256").update(code).digest("hex").slice(0, 8)}.js`;
  return {
    file,
    plugin: {
      name: "gritleaf-push-worker",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: file, source: code });
      },
    },
  };
}
