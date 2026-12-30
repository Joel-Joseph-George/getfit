import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BUILT = new URL("../../../crates/api/site/index.html", import.meta.url);
const mainFile = (html: string) => /assets\/index-[\w-]+\.js/.exec(html)?.[0];

/**
 * Right after publishing, Cloudflare hands out the old version for a moment longer. A test
 * that gets some old and some new files fails for no reason, so wait until the live site
 * has given the version in `site/` ten times in a row. Without a build there's nothing to
 * compare, and the tests take the live site as it is.
 */
export default async function waitForVersion() {
  const live = process.env["LIVE_URL"];
  if (!live || !existsSync(BUILT)) return;
  const wanted = mainFile(readFileSync(BUILT, "utf8"));
  if (!wanted) throw new Error("No main file in site/index.html. Run `pnpm site:build` again.");
  const deadline = Date.now() + 120_000;
  let inARow = 0;
  while (inARow < 10) {
    if (Date.now() > deadline)
      throw new Error(`${live} doesn't serve the version in site/ (${wanted}). Was it published?`);
    const res = await fetch(live, { signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    const same = res?.ok && mainFile(await res.text()) === wanted;
    inARow = same ? inARow + 1 : 0;
    await sleep(same ? 300 : 2_000);
  }
}
