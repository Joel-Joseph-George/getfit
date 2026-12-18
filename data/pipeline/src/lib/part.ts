import { canonicalJson, validateCatalog, type CatalogInput, type Issue } from "@getfit/catalog";

export class CatalogPartError extends Error {
  override name = "CatalogPartError";
  constructor(readonly errors: Issue[]) {
    super(`catalog part is invalid:\n${errors.map((e) => `  ${e.path}: ${e.message}`).join("\n")}`);
  }
}

/**
 * Validates a catalog part and renders it as deterministic, pretty JSON.
 * @throws CatalogPartError when validation fails.
 */
export function renderPart(
  catalog: CatalogInput,
  validate: typeof validateCatalog = validateCatalog,
): { text: string; warnings: Issue[] } {
  const result = validate(catalog);
  if (!result.ok) throw new CatalogPartError(result.errors);
  return {
    text: `${JSON.stringify(JSON.parse(canonicalJson(result.catalog)), null, 2)}\n`,
    warnings: result.warnings,
  };
}
