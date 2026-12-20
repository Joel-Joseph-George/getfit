# @getfit/muscle-map

Front and back body diagram. Each shape is labelled with a catalog muscle id (`muscle:chest`, `muscle:lats`, …).

```tsx
<MuscleMap view="front" primary={ex.primaryMuscles} secondary={ex.secondaryMuscles} names={muscleNames} />
<MuscleMap view="back" heat={{ "muscle:lats": 12, "muscle:glutes": 3 }} />  // sets this week
```

- `viewsFor(muscles)` says which views to show for an exercise.
- **Colours** come from CSS custom properties (`--mm-base`, `--mm-primary`, `--mm-secondary`, `--mm-heat-1…4`), so app themes restyle the map.
- **Screen readers** read each SVG's title, e.g. "Front view. Primary: Chest. Secondary: Shoulders, Triceps."

## Shapes

`src/body-data.ts` is generated from [react-muscle-highlighter](https://github.com/soroojshehryar/react-muscle-highlighter) 1.2.0 (MIT, see `THIRD_PARTY_NOTICES.md`) by `scripts/vendor-body.ts`. To regenerate it, follow the steps at the top of that script. Relabelling:

- Upstream "upper-back" is split into **lats** (the large lower shape) and **middle back** (the shoulder-blade shapes).
- "gluteal" is split into **glutes** (gluteus maximus) and **abductors** (gluteus medius).
- "obliques" count as **abdominals**.

A test checks that every catalog muscle is drawn in every view the catalog lists for it.

## Demo and browser tests

```bash
pnpm --filter @getfit/muscle-map demo   # http://localhost:5173
pnpm --filter @getfit/muscle-map e2e    # Playwright: Chromium + WebKit, phone + desktop, axe
```

Screenshot baselines (`e2e/__screenshots__`) are Linux renders from CI, so visual checks run only on Linux. If the drawing changes on purpose, download the `playwright-muscle-map` artifact from the failed CI run and commit the new images.
