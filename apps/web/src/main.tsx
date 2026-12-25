import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App.tsx";
import { watchInstall } from "./lib/install.ts";
import { applyTheme, readPreference, resolveTheme, systemPrefersDark } from "./theme/theme.ts";

// Apply the saved theme before the first render, so a dark choice never flashes light.
applyTheme(
  document.documentElement,
  resolveTheme(readPreference(window.localStorage), systemPrefersDark(window)),
);

// Before rendering: the browser may offer installing at any moment.
watchInstall();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker (app-shell cache) only in built apps; dev stays cache-free.
if (import.meta.env.PROD) registerSW({ immediate: true });

// Loaded separately, so it doesn't hold up the first screen.
import("./data/keep-data.ts")
  .then(({ keepLoggedData }) => keepLoggedData())
  .catch((cause: unknown) => console.error("Asking to keep data failed", cause));
