/**
 * JSON Schema files generated from the Zod schemas, committed under
 * `packages/catalog/schema/` so editors and non-TS tools can validate catalog
 * files. A test fails if the committed files drift from the Zod source.
 */
import { z } from "./zod.ts";
import { Manifest } from "./bundle.ts";
import { ChunkedManifest } from "./chunks.ts";
import { Catalog } from "./schema.ts";

const BASE = "https://github.com/Joel-Joseph-George/getfit/blob/main/packages/catalog/schema";

export function jsonSchemas(): Record<string, string> {
  const render = (schema: z.ZodType, file: string, title: string) =>
    `${JSON.stringify(
      {
        $id: `${BASE}/${file}`,
        title,
        ...z.toJSONSchema(schema, { io: "input", target: "draft-2020-12" }),
      },
      null,
      2,
    )}\n`;
  return {
    "catalog.schema.json": render(Catalog, "catalog.schema.json", "GetFit catalog"),
    "manifest.schema.json": render(
      Manifest,
      "manifest.schema.json",
      "GetFit catalog bundle manifest",
    ),
    "chunked-manifest.schema.json": render(
      ChunkedManifest,
      "chunked-manifest.schema.json",
      "GetFit chunked catalog bundle manifest",
    ),
  };
}
