import { canonicalJson, validateCatalog, type Issue } from "@getfit/catalog";
import { importExercises } from "./transform.ts";

export class CatalogPartError extends Error {
  override name = "CatalogPartError";
  constructor(readonly errors: Issue[]) {
    super(
      `exercise catalog part is invalid:\n${errors.map((e) => `  ${e.path}: ${e.message}`).join("\n")}`,
    );
  }
}

/**
 * Raw upstream JSON → validated, deterministic catalog part text.
 * @throws CatalogPartError when the mapped catalog fails validation.
 */
export function buildExercisesPart(
  raw: unknown,
  validate: typeof validateCatalog = validateCatalog,
): { text: string; skipped: Issue[]; warnings: Issue[] } {
  const { catalog, skipped } = importExercises(raw);
  const result = validate(catalog);
  if (!result.ok) throw new CatalogPartError(result.errors);
  const text = `${JSON.stringify(JSON.parse(canonicalJson(result.catalog)), null, 2)}\n`;
  return { text, skipped, warnings: result.warnings };
}
