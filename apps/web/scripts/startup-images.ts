import type { HtmlTagDescriptor, Plugin } from "vite";

/**
 * What an iPhone shows while the installed app starts (#102); black without these. It
 * only takes an image of exactly its screen's size. The PNGs in public/startup are made
 * with `pnpm startup-images`.
 */

/** [width, height, pixels per point] of every iPhone that runs a supported iOS, upright. */
export const SCREENS = [
  [750, 1334, 2], // SE 2, SE 3
  [828, 1792, 2], // XR, 11
  [1125, 2436, 3], // XS, 11 Pro
  [1080, 2340, 3], // 12 mini, 13 mini
  [1242, 2688, 3], // XS Max, 11 Pro Max
  [1170, 2532, 3], // 12, 13, 14, 16e, 17e
  [1284, 2778, 3], // 12 and 13 Pro Max, 14 Plus
  [1179, 2556, 3], // 14 Pro, 15, 16
  [1290, 2796, 3], // 14 and 15 Pro Max, 15 and 16 Plus
  [1206, 2622, 3], // 16 Pro, 17, 18 Pro
  [1260, 2736, 3], // Air
  [1320, 2868, 3], // 16, 17 and 18 Pro Max
] as const;

export const THEMES = ["light", "dark"] as const;

export const fileName = (width: number, height: number, theme: (typeof THEMES)[number]) =>
  `startup/${width}x${height}-${theme}.png`;

export function startupLinks(): HtmlTagDescriptor[] {
  return SCREENS.flatMap(([width, height, ratio]) =>
    THEMES.map((theme) => ({
      tag: "link",
      injectTo: "head" as const,
      attrs: {
        rel: "apple-touch-startup-image",
        media: [
          `(device-width: ${width / ratio}px)`,
          `(device-height: ${height / ratio}px)`,
          `(-webkit-device-pixel-ratio: ${ratio})`,
          "(orientation: portrait)",
          `(prefers-color-scheme: ${theme})`,
        ].join(" and "),
        href: `/${fileName(width, height, theme)}`,
      },
    })),
  );
}

/** Adds the links to index.html. */
export function startupImages(): Plugin {
  return { name: "gritleaf-startup-images", transformIndexHtml: () => startupLinks() };
}
