// Draws public/startup/*.png: the leaf in the middle of the app's own background, so the
// app seems to appear behind it. Run `pnpm startup-images` after a change to the symbol.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { fileName, SCREENS, THEMES } from "./startup-images.ts";

const PUBLIC = join(import.meta.dirname, "../public");
// --gl-bg in src/styles.css; the leaf is ink on paper, and signal yellow in the dark.
const COLORS = {
  light: { page: "#f6f5f0", leaf: "#111113" },
  dark: { page: "#0b0b0c", leaf: "#ffd400" },
};

const svg = await readFile(join(PUBLIC, "favicon.svg"), "utf8");
await mkdir(join(PUBLIC, "startup"), { recursive: true });
const browser = await chromium.launch();
for (const [width, height, ratio] of SCREENS) {
  const page = await browser.newPage({
    viewport: { width: width / ratio, height: height / ratio },
    deviceScaleFactor: ratio,
  });
  for (const theme of THEMES) {
    const { page: background, leaf } = COLORS[theme];
    await page.setContent(
      `<body style="margin:0;height:100vh;display:grid;place-items:center;background:${background}">
        <style>svg{width:148px;height:148px}</style>${svg.replaceAll("#111113", leaf)}</body>`,
    );
    await page.screenshot({ path: join(PUBLIC, fileName(width, height, theme)) });
  }
  await page.close();
}
await browser.close();
