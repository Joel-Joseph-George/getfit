import { readFile } from "node:fs/promises";
import { validateCatalog, type Issue } from "@getfit/catalog";

export interface ValidateFileResult {
  /** 0 = valid, 1 = catalog has errors, 2 = file could not be read/parsed. */
  exitCode: 0 | 1 | 2;
  lines: string[];
}

const fmt = (kind: string, i: Issue) => `${kind} ${i.path}: ${i.message}`;

/**
 * Validates a catalog JSON file and returns a human-readable report.
 * `read` is injectable for tests.
 */
export async function validateFile(
  path: string,
  read: (path: string) => Promise<string> = (p) => readFile(p, "utf8"),
): Promise<ValidateFileResult> {
  let text: string;
  try {
    text = await read(path);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { exitCode: 2, lines: [`cannot read ${path}: ${code ?? (err as Error).message}`] };
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { exitCode: 2, lines: [`${path} is not valid JSON: ${(err as Error).message}`] };
  }

  const result = validateCatalog(json);
  const lines = result.warnings.map((w) => fmt("warning", w));
  if (!result.ok) {
    lines.push(...result.errors.map((e) => fmt("error", e)));
    lines.push(`✖ ${path}: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
    return { exitCode: 1, lines };
  }
  const c = result.catalog;
  lines.push(
    `✔ ${path}: ${c.exercises.length} exercises, ${c.foods.length} foods, ${c.recipes.length} recipes, ` +
      `${c.muscles.length} muscles, ${c.sources.length} sources — ${result.warnings.length} warning(s)`,
  );
  return { exitCode: 0, lines };
}
