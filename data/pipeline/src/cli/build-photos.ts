// Usage: pnpm catalog:photos
// Makes our own copy of the exercise photos in data/catalog/photos/ (not committed, 49 MB):
// downloads the pinned originals (100 MB), checks them and converts them to WebP. Does nothing
// when the copy is already there.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Catalog } from "@getfit/catalog";
import sharp from "sharp";
import { fetchPhotos, hasPhotos, writePhotos } from "../sources/free-exercise-db/photos.ts";
import { PHOTO_SET } from "../sources/free-exercise-db/upstream.ts";

const catalogDir = fileURLToPath(new URL("../../../catalog/", import.meta.url));
const dir = `${catalogDir}photos/${PHOTO_SET}/`;

try {
  if (await hasPhotos(dir, PHOTO_SET)) {
    console.log(`photos ${PHOTO_SET} (already there)`);
  } else {
    const part = Catalog.parse(
      JSON.parse(await readFile(`${catalogDir}parts/exercises.json`, "utf8")),
    );
    const { files, bytes } = await writePhotos({
      photos: await fetchPhotos(),
      wanted: part.exercises.flatMap((e) => e.images),
      dir,
      set: PHOTO_SET,
      // Half the bytes of the originals, with no difference you can see. A few are very large.
      convert: (photo) =>
        sharp(photo)
          .resize({ width: 850, withoutEnlargement: true })
          .webp({ quality: 70, effort: 5 })
          .toBuffer(),
    });
    console.log(`photos ${PHOTO_SET}: ${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
