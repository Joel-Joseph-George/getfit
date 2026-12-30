/**
 * Makes "public/Gritleaf Health.shortcut" (#44): the shortcut that sends a person's Apple
 * Health numbers to Gritleaf. iPhones only take shortcuts that Apple signed, so this needs
 * a Mac that's signed in to iCloud: `pnpm --filter @getfit/web health-shortcut`.
 * The file's name becomes the shortcut's.
 * Apple's certificate in the file of 30 December 2026 ends on 25 January 2028: sign it again before.
 *
 * The parts have the form that Shortcuts itself saves on iOS 27. The server's side is
 * crates/core/src/health.rs, and crates/core/fixtures/apple-health.json has what is sent.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fingerprint, healthShortcut } from "./health-shortcut.ts";

const target = join(import.meta.dirname, "../public/Gritleaf Health.shortcut");
const folder = mkdtempSync(join(tmpdir(), "gritleaf-"));
try {
  const plain = join(folder, "Gritleaf Health.shortcut");
  writeFileSync(plain, JSON.stringify(healthShortcut()));
  execFileSync("plutil", ["-convert", "binary1", plain]);
  // "anyone": the other mode puts details of the signer's account in the file.
  execFileSync("shortcuts", ["sign", "--mode", "anyone", "--input", plain, "--output", target], {
    stdio: "inherit",
  });
  // For the test that notices when the steps changed and the signed file didn't.
  writeFileSync(join(import.meta.dirname, "health-shortcut.signed"), `${fingerprint()}\n`);
  console.log(`Made ${target}`);
} finally {
  rmSync(folder, { recursive: true });
}
