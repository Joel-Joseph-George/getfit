import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { parse, YAMLParseError } from "yaml";
import type { RecipeSource } from "./build.ts";

export class RecipeLoadError extends Error {
  override name = "RecipeLoadError";
}

/** Parses YAML, turning syntax errors into a message with file, line and column. */
export function parseYaml(text: string, file: string): unknown {
  try {
    return parse(text, { prettyErrors: true, strict: true, uniqueKeys: true });
  } catch (err) {
    if (err instanceof YAMLParseError) {
      const pos = err.linePos?.[0];
      throw new RecipeLoadError(
        `${file}${pos ? `:${pos.line}:${pos.col}` : ""}: ${err.message.split("\n")[0]}`,
        { cause: err },
      );
    }
    throw err;
  }
}

/** Reads `collection.yaml` and every other `*.yaml` recipe in a folder. */
export async function loadCollection(
  dir: string,
): Promise<{ collection: unknown; recipes: RecipeSource[] }> {
  const names = (await readdir(dir)).filter((f) => f.endsWith(".yaml")).sort();
  if (!names.includes("collection.yaml"))
    throw new RecipeLoadError(`${dir} has no collection.yaml`);
  const read = async (f: string) =>
    parseYaml(await readFile(join(dir, f), "utf8"), join(basename(dir), f));
  const collection = await read("collection.yaml");
  const recipes: RecipeSource[] = [];
  for (const f of names.filter((n) => n !== "collection.yaml")) {
    recipes.push({ name: f.slice(0, -".yaml".length), data: await read(f) });
  }
  return { collection, recipes };
}
