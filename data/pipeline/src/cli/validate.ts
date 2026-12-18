// Usage: pnpm catalog:validate <catalog.json> [...more]
import { resolve } from "node:path";
import { validateFile } from "../validate-file.ts";

// pnpm runs scripts inside the package dir; resolve paths from where the user ran the command.
const base = process.env["INIT_CWD"] ?? process.cwd();

const files = process.argv.slice(2).map((f) => resolve(base, f));
if (files.length === 0) {
  console.error("usage: catalog:validate <catalog.json> [...]");
  process.exit(2);
}
let exitCode = 0;
for (const file of files) {
  const result = await validateFile(file);
  for (const line of result.lines) (result.exitCode === 0 ? console.log : console.error)(line);
  exitCode = Math.max(exitCode, result.exitCode);
}
process.exit(exitCode);
