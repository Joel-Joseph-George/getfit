// CI guard: a production build (`pnpm build`) must not contain the test auth bypass.
// The bypass code carries the marker below; if the bundler kept it, fail.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const MARKER = "gritleaf-test-auth-bypass";
// The folder to check; without one, the normal build's.
const dist = resolve(process.argv[2] ?? new URL("../dist/", import.meta.url).pathname);

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const leaks = files(dist).filter(
  (f) => /\.(js|html)$/.test(f) && readFileSync(f, "utf8").includes(MARKER),
);
if (leaks.length > 0) {
  console.error(`Test auth bypass found in production build:\n${leaks.join("\n")}`);
  process.exit(1);
}
console.log("Production build has no test auth bypass.");
