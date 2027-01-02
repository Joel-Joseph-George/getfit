# Gritleaf

A food and gym tracker that knows Kerala food. Log a puttu and kadala curry by the piece, log your sets, and see how your week went. It installs on a phone like an app and works without a connection.

**Live app:** <https://gritleaf.getfit-api.workers.dev>

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/food-dark.webp"><img src="docs/images/food-light.webp" width="260" alt="The food diary: calories left today, macros, and each meal with its dishes"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/workout-dark.webp"><img src="docs/images/workout-light.webp" width="260" alt="A workout: what you lifted last time and what to try next, for each exercise"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/progress-dark.webp"><img src="docs/images/progress-light.webp" width="260" alt="Progress: streaks and a body weight chart with its 7-day average"></picture>
</p>

_Sample data._

Everything works without an account, and stays on your device. Signing in syncs it between your devices; that part is by invitation, because Gritleaf is made for a small group of friends.

## What it does

**Food**

- Log dishes by the piece, cup or serving, or in grams. Kerala dishes come first in the search, and Malayalam names work.
- Calories and macros against your own goals, split over your meals
- Scan a barcode, save meals you eat often, add your own foods and recipes, or enter only the calories
- Water, skipped meals, and moving food to another meal or day

**Gym**

- Log sets with last time's numbers beside them, and a suggestion for what to try next
- Templates: your own, ready-made ones, or one from a friend
- Gym mode: one exercise at a time with large buttons, a rest timer, and the screen kept on
- A plate calculator, notes that stay with an exercise, and swapping an exercise when a machine is taken
- 887 exercises with photos, steps and a muscle diagram

**Progress**

- Body weight with its 7-day average and a goal, and body measurements
- Strength for each exercise, sets per muscle, streaks, a calendar, and weekly and monthly summaries
- Steps and calories burned from Apple Health, through a shortcut
- Reminders, if you want them

Your data is yours: export all of it, restore it from a backup, or delete your account in the app.

## Install it on your phone

- **iPhone:** open the live app in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open it in Chrome, then choose **Install app** or **Add to Home screen** from the menu.

Open it from its icon once while you're online. After that it works offline.

## Where the numbers come from

Nutrition is never made up or written by an AI. Every food in the library records its source.

| Source                                                                                      | What              | Licence                                                                   |
| ------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------- |
| Our own Kerala recipes ([`data/recipes/kerala`](data/recipes/kerala))                       | 95 dishes         | Computed from the ingredients; each cites the recipe its amounts are from |
| Indian Food Composition Tables 2017 (ICMR–NIN)                                              | 542 ingredients   | Taken from a package released under MIT                                   |
| [Indian Nutrient Databank](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-) | 860 dishes        | None stated                                                               |
| [USDA FoodData Central](https://fdc.nal.usda.gov)                                           | 13,643 foods      | Public domain (CC0)                                                       |
| [Open Food Facts](https://world.openfoodfacts.org)                                          | Scanned barcodes  | ODbL; looked up online, not stored in this repo                           |
| [free-exercise-db](https://github.com/yuhonas/free-exercise-db)                             | Exercises, photos | Unlicense (public domain)                                                 |
| [react-muscle-highlighter](https://github.com/soroojshehryar/react-muscle-highlighter)      | Muscle diagram    | MIT                                                                       |

[`data/catalog/README.md`](data/catalog/README.md) has the details: what was corrected, what was left out, and why.

## How it's built

| Part                  | With                                                                                |
| --------------------- | ----------------------------------------------------------------------------------- |
| `apps/web`            | The app: React 19, TypeScript, Vite, Tailwind 4, TanStack Router, Dexie (IndexedDB) |
| `crates/api`          | The server: Rust on Cloudflare Workers, with a D1 (SQLite) database                 |
| `crates/core`         | The server's rules in plain Rust: sync, sign-in, reminders and recipe maths         |
| `packages/catalog`    | The food and exercise library's schema, checks and search                           |
| `packages/muscle-map` | The body diagram                                                                    |
| `data/pipeline`       | Builds the library from its sources                                                 |

The phone's own copy of your data is the main one, so the app never waits for a server. Changes are queued and synced when there's a connection. It all runs on Cloudflare's free plan.

The app is called Gritleaf. The repo and packages still have the project's first name, `getfit`.

## Run it yourself

You need Node 22 or newer and pnpm 10. The server also needs Rust through [rustup](https://rustup.rs).

```bash
pnpm install
pnpm catalog:build               # the food and exercise library
pnpm --filter @getfit/web dev    # http://localhost:5173
```

That's the whole app without signing in. `pnpm catalog:photos` adds the exercise photos (a 100 MB download). To run the server and sign in too, see [`crates/api/README.md`](crates/api/README.md).

Before opening a pull request:

```bash
pnpm check            # format, lint, types, tests
pnpm test:coverage
cargo cov             # if you changed Rust
```

## More

- [Scope and architecture](docs/SCOPE.md)
- [Testing](docs/TESTING.md)
- [Design](docs/design/README.md)
- [Security](SECURITY.md)
