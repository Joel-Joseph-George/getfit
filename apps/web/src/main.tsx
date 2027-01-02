import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App.tsx";
import { openAhead } from "./data/db-slow.ts";
import { getDb } from "./data/db.ts";
import {
  checkOnReturn,
  reloadOnNewVersion,
  watchUse,
  whenNothingIsLost,
} from "./lib/app-update.ts";
import { fontsFirst } from "./lib/fonts-first.ts";
import { watchInstall } from "./lib/install.ts";
import { followTextSize } from "./lib/text-size.ts";
import { applyTheme, readPreference, resolveTheme, systemPrefersDark } from "./theme/theme.ts";

// Apply the saved theme before the first render, so a dark choice never flashes light.
applyTheme(
  document.documentElement,
  resolveTheme(readPreference(window.localStorage), systemPrefersDark(window)),
);

followTextSize();

// Before rendering: the browser may offer installing at any moment.
watchInstall();
watchUse();

// The first screen waits for what's saved, so the database opens while it's being drawn.
void openAhead(getDb());

void fontsFirst().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);

// Service worker (app-shell cache) only in built apps; dev stays cache-free.
if (import.meta.env.PROD) {
  const switchVersion = registerSW({
    immediate: true,
    // A new version is downloaded and waits.
    onNeedRefresh: () => whenNothingIsLost(() => void switchVersion()),
    // The plugin misses this on a first visit, so app-update.ts handles it.
    onNeedReload: () => {},
    onRegisteredSW: (_url, registration) => {
      if (registration) checkOnReturn(registration);
    },
  });
  reloadOnNewVersion();
}

// Loaded separately, so it doesn't hold up the first screen.
import("./data/keep-data.ts")
  .then(({ keepLoggedData }) => keepLoggedData())
  .catch((cause: unknown) => console.error("Asking to keep data failed", cause));

// Later still: unpacking the library is work the first screen shouldn't wait for.
setTimeout(() => {
  import("./data/library-ahead.ts")
    .then(({ getLibraryAhead }) => getLibraryAhead())
    .catch((cause: unknown) => console.error("Getting the library ahead of time failed", cause));
}, 3000);
