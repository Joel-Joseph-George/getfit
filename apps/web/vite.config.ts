import { execFileSync } from "node:child_process";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { pushWorker } from "./scripts/push-worker.ts";
import { serveCatalog } from "./scripts/serve-catalog.ts";
import { startupImages } from "./scripts/startup-images.ts";
import { testAuthEnabled } from "./scripts/test-auth-mode.ts";

// Brand colours for the manifest (the full tokens are in src/styles.css).
const INK = "#111113";
const SIGNAL_YELLOW = "#ffd400";

export default defineConfig(async ({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // The test-only auth bypass is compiled in for local dev, unit tests and the
  // e2e build. A plain `vite build` (production) leaves it out entirely: the
  // constant is `false`, so the bundler drops the bypass code.
  const testAuth = testAuthEnabled(mode, env);

  // Sent with feedback (#164). Always the same in tests, for the pictures.
  const version = testAuth
    ? "test"
    : execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();

  // Reminders (#48): shows notifications. Development has no service worker.
  const push = command === "build" ? await pushWorker() : undefined;

  return {
    define: {
      __TEST_AUTH_BYPASS__: JSON.stringify(testAuth),
      __APP_VERSION__: JSON.stringify(version),
    },
    plugins: [
      react(),
      tailwindcss(),
      serveCatalog(),
      startupImages(),
      push?.plugin,
      VitePWA({
        // A new version waits until src/lib/app-update.ts says that nothing is lost.
        registerType: "prompt",
        injectRegister: false,
        includeAssets: ["favicon.ico", "favicon.svg", "apple-touch-icon.png"],
        manifest: {
          id: "/",
          name: "Gritleaf",
          short_name: "Gritleaf",
          description: "Kerala-first food tracking and serious strength training.",
          start_url: "/",
          scope: "/",
          display: "standalone",
          orientation: "any",
          theme_color: INK,
          background_color: SIGNAL_YELLOW,
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
            {
              src: "/icons/maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          // App shell: every built asset (JS, CSS, fonts, icons) is precached, and
          // any navigation (e.g. /gym opened offline) is answered with index.html.
          globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2,webmanifest}"],
          // An iPhone keeps the one it needs itself, when the app is installed.
          // The browser keeps the reminders script together with the service worker.
          globIgnores: ["startup/*", "assets/push-*.js"],
          importScripts: push ? [`/${push.file}`] : [],
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/api\//, /\.shortcut$/],
          cleanupOutdatedCaches: true,
          // Take control on first visit, so the very first load is already offline-ready.
          clientsClaim: true,
          // Exercise photos are kept once seen, so an exercise opened online still shows
          // its pictures offline.
          runtimeCaching: [
            {
              // The barcode reader (#49), 1 MB: only for people who scan, then kept.
              urlPattern: /\/assets\/zxing_reader-[^/]+\.wasm$/,
              handler: "CacheFirst",
              options: { cacheName: "barcode-reader", expiration: { maxEntries: 1 } },
            },
            {
              urlPattern: /\/exercise-photos\//,
              handler: "CacheFirst",
              options: {
                cacheName: "exercise-images",
                expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
      }),
    ],
    preview: { port: 4318, strictPort: true },
    server: {
      port: 5173,
      // The API (`pnpm api:dev`) on the app's own address, so its cookies work. Also for `preview`.
      proxy: { "/api": "http://127.0.0.1:8787" },
    },
  };
});
