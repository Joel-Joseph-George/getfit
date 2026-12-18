// Usage: pnpm catalog:validate <catalog.json> [...more]
import { validateFile } from "../validate-file.ts";

const files = process.argv.slice(2);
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
