// Writes packages/catalog/schema/*.json from the Zod schemas.
// Usage: pnpm --filter @getfit/catalog schema:generate
import { writeFileSync } from "node:fs";
import { jsonSchemas } from "../json-schema.ts";

const dir = new URL("../../schema/", import.meta.url);
for (const [file, text] of Object.entries(jsonSchemas())) {
  writeFileSync(new URL(file, dir), text);
  console.log(`wrote schema/${file}`);
}
