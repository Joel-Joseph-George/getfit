/**
 * `pnpm catalog:build` without the file I/O: parts in, bundle + report + sizes out.
 */
import type { ChunkedBundle, Issue } from "@getfit/catalog";
import { assembleCatalog, splitChunks, type PartInput } from "./assemble.ts";
import { checkBudget, measure, type Sizes } from "./budget.ts";
import { buildRelease } from "./release.ts";
import { renderReport, reportProblems, spotCheck, type SpotCheckReport } from "./report.ts";

export interface BuildInput {
  parts: readonly PartInput[];
  /** The committed manifest, if any (keeps the version when content is unchanged). */
  previousManifest: unknown;
  now: Date;
}

export type BuildResult =
  | { ok: false; errors: Issue[] }
  | {
      ok: true;
      bundle: ChunkedBundle;
      /** true when the content differs from `previousManifest`. */
      changed: boolean;
      report: SpotCheckReport;
      reportMarkdown: string;
      /** Validation warnings for the merged catalog (also covered by the report). */
      warnings: Issue[];
      sizes: Record<string, Sizes>;
      /** Unexplained report rows and budget violations; the build fails if any. */
      problems: string[];
    };

export async function buildCatalogBundle(input: BuildInput): Promise<BuildResult> {
  const assembled = assembleCatalog(input.parts);
  if (!assembled.ok) return { ok: false, errors: assembled.errors };

  const { bundle, changed } = await buildRelease(
    splitChunks(assembled.catalog),
    input.previousManifest,
    input.now,
  );
  const report = spotCheck(assembled.catalog);
  const sizes: Record<string, Sizes> = {};
  const problems = reportProblems(report);
  for (const chunk of bundle.manifest.chunks) {
    const s = measure(bundle.files[chunk.file]!);
    sizes[chunk.name] = s;
    problems.push(...checkBudget(chunk.name, s));
  }
  return {
    ok: true,
    bundle,
    changed,
    report,
    reportMarkdown: renderReport(report, { version: bundle.manifest.version }),
    warnings: assembled.warnings,
    sizes,
    problems,
  };
}
