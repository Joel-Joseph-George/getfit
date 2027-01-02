# @getfit/web — Gritleaf

The installable, offline-first web app. React 19 + Vite, TanStack Router + Query, `vite-plugin-pwa` (Workbox).

```bash
pnpm catalog:build                     # once, for the food and exercise library
pnpm --filter @getfit/web dev          # http://localhost:5173 (no service worker)
pnpm --filter @getfit/web build        # production build in dist/
pnpm --filter @getfit/web preview      # serve dist/ on http://localhost:4318 (service worker on)
pnpm --filter @getfit/web test         # Vitest + Testing Library
pnpm --filter @getfit/web e2e          # Playwright, see docs/TESTING.md
```

- **Shell:** `src/shell/AppShell.tsx`. Bottom tabs under 768 px, a dark left rail with the Gritleaf lockup from 768 px up.
- **Routes:** `src/router.tsx` (code-based): the tabs are `/food`, `/gym`, `/progress` and `/friends`; `/` redirects to `/food`. Most screens load when they're first opened.
- **Offline:** every built asset is precached; any navigation falls back to `index.html`, so the shell opens offline.
- **Brand assets** (`public/`, `src/shell/*.svg`) are copied from the Gritleaf logo kit v1.
- **Design tokens** (#21): `src/styles.css` (Tailwind v4 `@theme`), every value from `docs/design/README.md`. Utilities like `bg-surface`, `text-muted`, `border-line`, `text-row`, `min-h-tap`. Themes are `data-theme="light|dark|gym"`; they nest, so a dark panel or a Gym-mode screen is one attribute (`ThemeScope`).
- **Theme choice:** light, dark or system, saved in `localStorage["gritleaf-theme"]` (`src/theme`). The switcher is on the Friends page, with the other settings. Gym mode is a theme a screen sets for itself: dark palette, stronger lines, 56 px tap targets.
- **Components:** shadcn/ui-style, in `src/components/ui` (Radix primitives, square corners, no shadows). The gallery at `/design` shows each one in light, dark and Gym.
- **Test auth bypass:** dev, Vitest and `build:e2e` builds read a fake user from `localStorage["gritleaf-test-auth-bypass"]` (`e2e/fixtures.ts` → `signedIn`). Production builds compile it out, and CI fails if it's found (`pnpm check:no-test-auth`).
