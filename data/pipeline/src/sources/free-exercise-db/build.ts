import type { Issue, validateCatalog } from "@getfit/catalog";
import { renderPart } from "../../lib/part.ts";
import { importExercises } from "./transform.ts";

export { CatalogPartError } from "../../lib/part.ts";

/**
 * Raw upstream JSON → validated, deterministic catalog part text.
 * @throws CatalogPartError when the mapped catalog fails validation.
 */
export function buildExercisesPart(
  raw: unknown,
  validate?: typeof validateCatalog,
): { text: string; skipped: Issue[]; warnings: Issue[] } {
  const { catalog, skipped } = importExercises(raw);
  return { ...renderPart(catalog, validate), skipped };
}
