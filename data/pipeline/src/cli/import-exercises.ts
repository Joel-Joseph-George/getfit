// Usage: pnpm catalog:import:exercises
// Downloads the pinned free-exercise-db release, verifies it, and writes
// data/catalog/parts/exercises.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { buildExercisesPart } from "../sources/free-exercise-db/build.ts";
import { fetchUpstream } from "../sources/free-exercise-db/fetch.ts";

const out = new URL("../../../catalog/parts/exercises.json", import.meta.url);
try {
  const { text, skipped, warnings } = buildExercisesPart(await fetchUpstream());
  mkdirSync(new URL(".", out), { recursive: true });
  writeFileSync(out, text);
  for (const s of skipped) console.warn(`skipped ${s.path}: ${s.message}`);
  console.log(`wrote ${out.pathname} (${skipped.length} skipped, ${warnings.length} warnings)`);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
