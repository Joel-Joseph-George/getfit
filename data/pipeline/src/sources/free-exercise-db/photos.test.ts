import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gz, tar } from "../../../test/tar.ts";
import { fetchPhotos, hasPhotos, photosDigest, photosInArchive, writePhotos } from "./photos.ts";

const enc = new TextEncoder();
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const archive = gz(
  tar([
    { name: "repo-1970/", type: "5" },
    { name: "repo-1970/README.md", body: "hello" },
    { name: "repo-1970/exercises/Dips.json", body: "{}" },
    { name: "repo-1970/exercises/Dips/1.jpg", body: "down" },
    { name: "repo-1970/exercises/Dips/0.jpg", body: "up" },
    { name: "repo-1970/exercises/../../0.jpg", body: "outside" },
  ]),
);
const DIGEST = sha(`${sha("up")}  Dips/0.jpg\n${sha("down")}  Dips/1.jpg\n`);

describe("the photos in the archive", () => {
  it("are the .jpg files of the exercises, and nothing else", () => {
    expect([...photosInArchive(archive).keys()]).toEqual(["Dips/1.jpg", "Dips/0.jpg"]);
  });

  it("have one checksum, whatever their order", async () => {
    expect(await photosDigest(photosInArchive(archive))).toBe(DIGEST);
  });
});

describe("fetchPhotos", () => {
  const options = { expectedSha256: DIGEST, attempts: 2, sleep: () => Promise.resolve() };

  it("tries again after a cut-off archive, then returns the checked photos", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(archive.slice(0, 40)))
      .mockResolvedValueOnce(new Response(archive.slice()));
    const photos = await fetchPhotos({ ...options, fetchImpl });
    expect(photos.size).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("refuses photos that aren't the pinned ones", async () => {
    const fetchImpl = () => Promise.resolve(new Response(archive.slice()));
    await expect(
      fetchPhotos({ ...options, fetchImpl, expectedSha256: "0".repeat(64) }),
    ).rejects.toThrow(/checksum mismatch/);
  });
});

describe("writePhotos", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "photos-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));
  const photos = photosInArchive(archive);
  const convert = (b: Uint8Array) => Promise.resolve(enc.encode(new TextDecoder().decode(b) + "!"));

  it("writes what the catalog wants, in place of what was there", async () => {
    await writeFile(join(dir, "old.webp"), "old");
    expect(await hasPhotos(dir, "v1")).toBe(false);
    const wanted = ["Dips/0.webp", "Dips/1.webp", "Dips/0.webp"];
    expect(await writePhotos({ photos, wanted, dir, set: "v1", convert })).toEqual({
      files: 2,
      bytes: 8,
    });
    expect(await readFile(join(dir, "Dips/0.webp"), "utf8")).toBe("up!");
    expect((await readdir(dir)).sort()).toEqual([".done", "Dips"]);
    expect(await hasPhotos(dir, "v1")).toBe(true);
    expect(await hasPhotos(dir, "v2")).toBe(false);
  });

  it("isn't done when a photo can't be converted", async () => {
    const fails = () => Promise.reject(new Error("bad photo"));
    await expect(
      writePhotos({ photos, wanted: ["Dips/0.webp"], dir, set: "v1", convert: fails }),
    ).rejects.toThrow("bad photo");
    expect(await hasPhotos(dir, "v1")).toBe(false);
  });

  it("names a photo that upstream doesn't have", async () => {
    await expect(
      writePhotos({ photos, wanted: ["Squat/0.webp"], dir, set: "v1", convert }),
    ).rejects.toThrow("photos missing upstream: 1, such as Squat/0.webp");
  });
});
