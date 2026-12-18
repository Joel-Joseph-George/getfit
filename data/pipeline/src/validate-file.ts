import { readFile } from "node:fs/promises";
import { Catalog, validateCatalog, type Issue } from "@getfit/catalog";

export interface ValidateFileResult {
  /** 0 = valid, 1 = catalog has errors, 2 = file could not be read/parsed. */
  exitCode: 0 | 1 | 2;
  lines: string[];
}

type Read = (path: string) => Promise<string>;
const defaultRead: Read = (p) => readFile(p, "utf8");
const fmt = (kind: string, i: Issue) => `${kind} ${i.path}: ${i.message}`;

async function load(path: string, read: Read): Promise<{ json: unknown } | { failure: string }> {
  let text: string;
  try {
    text = await read(path);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { failure: `cannot read ${path}: ${code ?? (err as Error).message}` };
  }
  try {
    return { json: JSON.parse(text) };
  } catch (err) {
    return { failure: `${path} is not valid JSON: ${(err as Error).message}` };
  }
}

/**
 * Validates catalog part files together: each file may reference foods and
 * sources defined in the others (e.g. Kerala recipes using IFCT and USDA
 * ingredients), and none may redefine another's ids. `read` is injectable for tests.
 */
export async function validateFiles(
  paths: readonly string[],
  read: Read = defaultRead,
): Promise<ValidateFileResult[]> {
  const loaded = await Promise.all(paths.map((p) => load(p, read)));
  // Files that pass the schema can serve as dependencies of the others.
  const parsed = loaded.map((l) => ("json" in l ? Catalog.safeParse(l.json) : undefined));

  return loaded.map((l, i): ValidateFileResult => {
    const path = paths[i]!;
    if ("failure" in l) return { exitCode: 2, lines: [l.failure] };
    const dependencies = parsed.flatMap((p, j) => (j !== i && p?.success ? [p.data] : []));
    const result = validateCatalog(l.json, { dependencies });
    const lines = result.warnings.map((w) => fmt("warning", w));
    if (!result.ok) {
      lines.push(...result.errors.map((e) => fmt("error", e)));
      lines.push(
        `✖ ${path}: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`,
      );
      return { exitCode: 1, lines };
    }
    const c = result.catalog;
    lines.push(
      `✔ ${path}: ${c.exercises.length} exercises, ${c.foods.length} foods, ${c.recipes.length} recipes, ` +
        `${c.muscles.length} muscles, ${c.sources.length} sources — ${result.warnings.length} warning(s)`,
    );
    return { exitCode: 0, lines };
  });
}

/** Validates one standalone catalog file. */
export async function validateFile(
  path: string,
  read: Read = defaultRead,
): Promise<ValidateFileResult> {
  const [result] = await validateFiles([path], read);
  return result!;
}
