// Usage: pnpm catalog:validate <catalog.json> [...more]
// Files are validated together, so a part may reference foods defined in another.
import { resolve } from "node:path";
import { validateFiles } from "../validate-file.ts";

// pnpm runs scripts inside the package dir; resolve paths from where the user ran the command.
const base = process.env["INIT_CWD"] ?? process.cwd();

const files = process.argv.slice(2).map((f) => resolve(base, f));
if (files.length === 0) {
  console.error("usage: catalog:validate <catalog.json> [...]");
  process.exit(2);
}
let exitCode = 0;
for (const result of await validateFiles(files)) {
  for (const line of result.lines) (result.exitCode === 0 ? console.log : console.error)(line);
  exitCode = Math.max(exitCode, result.exitCode);
}
process.exit(exitCode);
