# @getfit/web — Gritleaf

The installable, offline-first web app. React 19 + Vite, TanStack Router + Query, `vite-plugin-pwa` (Workbox).

```bash
pnpm --filter @getfit/web dev          # http://localhost:5173 (no service worker)
pnpm --filter @getfit/web build        # production build in dist/
pnpm --filter @getfit/web preview      # serve dist/ on http://localhost:4318 (service worker on)
pnpm --filter @getfit/web test         # Vitest + Testing Library
pnpm --filter @getfit/web e2e          # Playwright, see docs/TESTING.md
```

- **Shell:** `src/shell/AppShell.tsx`. Bottom tabs under 768 px, a dark left rail with the Gritleaf lockup from 768 px up.
- **Routes:** `src/router.tsx` (code-based): `/food`, `/gym`, `/progress`, `/friends`; `/` redirects to `/food`.
- **Offline:** every built asset is precached; any navigation falls back to `index.html`, so the shell opens offline.
- **Brand assets** (`public/`, `src/shell/*.svg`) are copied from the Gritleaf logo kit v1. Colours and fonts here are the basics only; design tokens arrive with #21.
- **Test auth bypass:** dev, Vitest and `build:e2e` builds read a fake user from `localStorage["gritleaf-test-auth-bypass"]` (`e2e/fixtures.ts` → `signedIn`). Production builds compile it out, and CI fails if it's found (`pnpm check:no-test-auth`).
