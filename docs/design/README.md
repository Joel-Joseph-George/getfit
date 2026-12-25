# Gritleaf UI direction

The chosen look for the app, approved by the owner on 2026-12-21 (issue #19). The app is called
**Gritleaf**; the repo and packages stay `getfit`.

- **Food:** the round-3 boards: a calorie ring with macro tiles and one card per meal slot, with
  slot rules and add-food logic modelled on HealthifyMe.
- **Gym:** the round-2 boards: a dark one-handed logger with set types, supersets and an
  exercise clock.
- **Round 3b** fills the remaining gaps: a dark food theme, food on a tablet, exercise detail with
  the muscle map, and progress.

The live design canvas, with every round including the rejected ones, is the claude.ai artifact
"GetFit UI explorations" (private to the owner). The PNGs below are exported from it at 1× and
become the screenshot baselines in #21.

> **Data on the boards.** Every food's kcal and macros are real values from the catalog
> (`data/catalog/parts/*.json`, default portion). Goals, body weight, past days and workouts are
> **example values** and are labelled as such on the boards. Don't copy any number from a board
> into code or tests as if it were a fact.

## Boards

| Board                                                         | Size             | Theme | What it shows                                                                                                   |
| ------------------------------------------------------------- | ---------------- | ----- | --------------------------------------------------------------------------------------------------------------- |
| [food-01-home-phone](boards/food-01-home-phone.png)           | phone 390×844    | light | Ring (1,400 of 1,900 kcal), macro tiles, slot cards: in progress, over (hatched), skipped (dashed), next (bold) |
| [food-02-home-phone-dark](boards/food-02-home-phone-dark.png) | phone 390×844    | dark  | The same screen in the dark food theme                                                                          |
| [food-03-home-tablet](boards/food-03-home-tablet.png)         | tablet 1180×820  | light | Ring panel and quick track on the left, a 2×2 grid of slot cards on the right                                   |
| [food-04-home-laptop](boards/food-04-home-laptop.png)         | desktop 1280×800 | light | Rail, ring panel, slot cards with full food lists, an "Adding to" panel and a compact slot manager              |
| [food-05-meal-slots](boards/food-05-meal-slots.png)           | phone            | light | Reorder, rename, add and delete slots; a banner when slots don't add up to the goal                             |
| [food-06-edit-slot](boards/food-06-edit-slot.png)             | phone            | light | Name, time window, kcal goal, optional macro split, reminder                                                    |
| [food-07-add-food](boards/food-07-add-food.png)               | phone            | light | "Adding to Dinner ▾", search with source tags, quick track, plate of several items                              |
| [food-08-serving-sheet](boards/food-08-serving-sheet.png)     | phone            | light | Sourced unit or grams, ¼–2 chips and a stepper, live kcal and macros, "where this comes from"                   |
| [food-09-review-plate](boards/food-09-review-plate.png)       | phone            | light | Plate total, slot and day effect, edit or remove items, "Done · log to Dinner"                                  |
| [food-10-day-over-goal](boards/food-10-day-over-goal.png)     | phone            | light | Day closed over goal, shown in neutral hatching, with a "protein short" card                                    |
| [gym-01-logger](boards/gym-01-logger.png)                     | phone            | dark  | Prefilled rows, PREVIOUS column, W/D badges, superset rail, drop set as one row                                 |
| [gym-02-set-type-sheet](boards/gym-02-set-type-sheet.png)     | phone            | dark  | Set type and RPE sheet                                                                                          |
| [gym-03-gym-mode](boards/gym-03-gym-mode.png)                 | phone            | dark  | **Gym mode**: exercise and session clocks, up next, big steppers, one DONE button                               |
| [gym-04-finish-summary](boards/gym-04-finish-summary.png)     | phone            | dark  | Time split from set timestamps, sets per muscle, per-exercise time and volume                                   |
| [gym-05-superset-tablet](boards/gym-05-superset-tablet.png)   | tablet 1180×820  | dark  | Superset logger on a tablet                                                                                     |
| [gym-06-exercise-detail](boards/gym-06-exercise-detail.png)   | phone            | dark  | Muscle map (primary and helper muscles), best-set history, last session                                         |
| [progress-01-week](boards/progress-01-week.png)               | phone            | light | Body weight trend, kcal per day against the goal, sets-per-muscle heat map, best sets                           |

Coverage: phone, tablet and desktop; light and dark; gym mode. The dark food theme and the gym
screens share the same dark palette.

## Colours

One ink, one paper, one signal colour. Signal yellow marks the one thing to look at or press on a
screen. It is never the only way information is shown, and never a warning.

### Light (food, progress, everyday)

| Token         | Value                                       | Use                                                 |
| ------------- | ------------------------------------------- | --------------------------------------------------- |
| `paper`       | `#F6F5F0`                                   | Screen background                                   |
| `surface`     | `#FFFFFF`                                   | Cards                                               |
| `ink`         | `#111113`                                   | Text, bars, borders of main buttons, the ring panel |
| `line`        | `#E2E1D9`                                   | Card borders, bar track, dividers                   |
| `line-strong` | `#C9C8C0`                                   | Chips, dashed "skipped" border, disabled arrows     |
| `text-muted`  | `#6B6B66`                                   | Secondary text (4.9:1 on paper)                     |
| `signal`      | `#FFD400`                                   | The next action, ring progress, "goal met"          |
| `on-signal`   | `#111113`                                   | Text on yellow (13.2:1)                             |
| `hatch`       | `#111113` / `#8F8F89` at 135°, 3 px stripes | Amount over a goal                                  |

### Dark (gym, and food in dark mode)

| Token        | Value     | Use                                  |
| ------------ | --------- | ------------------------------------ |
| `bg`         | `#0B0B0C` | Screen background                    |
| `surface`    | `#161618` | Cards (dark food)                    |
| `raised`     | `#1D1D20` | Ring panel, tiles, steppers          |
| `raised-2`   | `#2A2A2E` | Tiles inside a raised panel          |
| `line`       | `#2C2C30` | Borders, dividers                    |
| `track`      | `#38383C` | Bar and ring track                   |
| `text`       | `#F5F5F2` | Text, bars                           |
| `text-muted` | `#A3A39D` | Secondary text (7.8:1 on bg)         |
| `text-faint` | `#8F8F89` | Labels, warm-up badges (6.1:1 on bg) |
| `signal`     | `#FFD400` | As in light                          |

Rules:

- **Over a goal is never red.** The amount over is drawn as grey hatching at the end of the bar,
  with "N over" in text.
- Never put yellow on white or paper: it fails contrast. Yellow sits on ink, or ink sits on yellow.
- `#8F8F89` is for the dark theme and for hatching only. On paper it is 3.0:1, too low for text.
- Brand green `#1F7A3D` from the logo kit is not used in the UI.

### Muscle map

`packages/muscle-map` reads CSS custom properties, so each theme sets its own:

| Property                      | Gym / dark                                 | Light                                      |
| ----------------------------- | ------------------------------------------ | ------------------------------------------ |
| `--mm-base`                   | `#2C2C30`                                  | `#E2E1D9`                                  |
| `--mm-primary`                | signal `#FFD400`                           | `#111113`                                  |
| `--mm-secondary`              | `#A3A39D`                                  | `#8F8F89`                                  |
| `--mm-heat-1` … `--mm-heat-4` | `#55555A`, `#85857F`, `#B9B9B3`, `#F5F5F2` | `#C9C8C0`, `#8F8F89`, `#4A4A47`, `#111113` |

The body outline (head, hands, feet) is one step off the background: `#1D1D20` on dark and
`#EFEEE8` on light. Heat moves away from the
background: darker on light, brighter on dark, so "more sets" always means "stands out more".

## Type

All from Google Fonts. Load only the weights listed.

| Family           | Weights       | Use                                                                                |
| ---------------- | ------------- | ---------------------------------------------------------------------------------- |
| Barlow Condensed | 500, 600, 700 | Headings (uppercase), every number (`font-variant-numeric: tabular-nums`), buttons |
| Barlow           | 400, 500, 600 | Body text, labels                                                                  |
| Anek Malayalam   | 400, 500      | Malayalam food names, shown beside the English name                                |

| Role                         | Phone                         | Tablet / desktop |
| ---------------------------- | ----------------------------- | ---------------- |
| Screen title (h1)            | 30–34 / 700 caps              | 42–44 / 700 caps |
| Card title (slot name)       | 21 / 700 caps                 | 24 / 700 caps    |
| Hero number (kcal left)      | 56 / 700                      | 64–72 / 700      |
| Ring centre                  | 32 / 700                      | 36 / 700         |
| Row number (kcal, kg × reps) | 17–22 / 600                   | 18–22 / 600      |
| Body                         | 14–16 / 400                   | 15–16 / 400      |
| Secondary                    | 13 / 400                      | 13–14 / 400      |
| Section label                | 12 / 500 caps, tracking 0.1em | same             |

## Spacing and size

- 4 px base. Common steps: 4, 6, 8, 10, 12, 14, 18, 22.
- Phone: 12 px screen gutter for cards, 18 px for headers and text; 6–8 px between cards.
- Tablet and desktop: 18–24 px gutters, 10–16 px gaps.
- Corners are square. No shadows; surfaces are separated by 1 px lines.
- Touch targets: at least 44×44 px. Some boards draw 40 px tall buttons; build them at 44.
  Gym-mode primary actions are 56 px or more, inside the thumb zone at the bottom.
- Board sizes used: phone 390×844, tablet 1180×820 (landscape), desktop 1280×800.

## Components

- **Ring panel:** a dark block with the kcal ring (yellow progress on the `track` colour), the big
  "kcal left" number, the goal line ("Goal 2,000 · today 1,900") and four macro tiles (protein,
  carbs, fat, fibre: eaten / goal with a thin bar). A tile's bar turns yellow when its goal is met.
- **Meal-slot card:** name (uppercase; a `custom` chip for user-made slots), "eaten / goal", a bar,
  a one-line food list (phone) or full list with weights (tablet and desktop), and **+ ADD**.
  States:
  - in progress: plain card
  - over: hatched end of the bar and "N over"
  - skipped: dashed border, "skipped · 0 / goal", Undo
  - next slot: 2 px ink border and a yellow + ADD
  - empty: "Nothing yet · usual time"
- **Bar:** 6 px (4 px in tiles, 8 px in tables). The track is `line`, the fill is `ink`; on dark,
  the track is `track` and the fill is `text`. Overflow is hatched.
- **Buttons:**
  - primary: yellow fill with ink text, condensed caps
  - secondary: 1.5 px ink border on a clear fill
  - tertiary: an underlined text link
- **Chip:** 12 px text in a 1 px `line-strong` border. Used for `custom` and `new` slots and for
  source tags (`USDA`, `INDB`, `Kerala recipe`).
- **Toggle:** 46×28; off is grey, on is ink with a yellow knob.
- **Navigation:**
  - phone: a bottom tab bar (Food · Gym · Progress · Friends), the current tab underlined
  - tablet: a 104 px dark rail
  - desktop: a 200 px dark rail with the horizontal lockup; the current item has a yellow fill
- **Bottom sheet** (serving picker, set type): it dims the screen behind it, has a grab handle and
  a close ✕, and puts its main action at the bottom.
- **Gym set row:** a set badge (1, 2, 3 or W, D, F, R, A), the PREVIOUS value, kg and reps prefilled,
  and a ✓. Warm-ups are grey and don't count toward volume, PRs or muscle sets.
- **Muscle map:** front and back views side by side. Exercise pages mark primary and helper
  muscles; progress uses heat. Helper muscles count ½ set.

## Meal-slot rules (owner decisions, 2026-12-21)

1. **Slot goals add up to the day goal.** If they don't, a yellow banner on Meal slots offers
   "Take N evenly from others" or "Make goal X", and Done stays off until they add up.
2. **Starter slots.** New users get five, with small snacks (our proposed split): Breakfast 25%,
   Mid-morning snack 10%, Lunch 30%, Evening snack 10%, Dinner 25%.
3. **Slots are the user's.** They can rename, retime, add, delete and reorder freely (Brunch,
   Pre-workout, Post-midnight…). Deleting a slot keeps its past logs. There's no hide switch.
4. **Skipping a slot** shows it as "skipped · 0 / goal", and **today's goal drops by that slot**:
   skipping a 100 kcal evening snack turns a 2,000 day into 1,900. Nothing moves to another slot.
   Undo brings it back.
5. **Over a goal**, for a slot or the day, shows "N over" in neutral hatching. Never red, never a
   warning.
6. **Optional per-slot macro split** (%) in Edit slot. Without one, a slot has only a kcal goal.
7. There's no "every day / today only" switch for now. Edits change the plan, and the plan's history
   may become a view later.

Example plan on the boards (example numbers; the owner's own pattern): goal 2,000 = Brunch 650
(11 am) + Lunch 500 + Pre-workout 300 + Evening snack 100 + Dinner 450.

## Add-food flow

Logging starts from a meal, as in HealthifyMe, and fixes the gaps users complain about there:
grams, several items at once, and free custom foods.

1. **Start from a slot.** Tap **+ ADD** on a slot card. The screen opens as "Adding to DINNER ▾",
   and the chip switches slots. The header shows the slot's goal and how much is left or over,
   counting what's on the plate.
2. **Find the food.**
   - Search in English or Malayalam. Each result shows its source tag and default portion
     ("INDB · 1 egg · 58 g").
   - Tabs: Results · Recent · Frequent · My meals.
   - When the search is empty, **Quick track · usual at dinner** lists foods logged in this slot
     before, each with its remembered amount.
   - Fallbacks: Quick kcal, Copy a past dinner, and Create food (free).
3. **+ puts the food's default portion on the plate.** The search stays open. Tapping the food's
   name opens the serving sheet instead.
4. **Serving sheet.**
   - Unit: the food's sourced household unit (serving, bowl, piece…) or grams. Grams are always
     offered.
   - Amount: ¼ · ½ · 1 · 1½ · 2 chips and a ± stepper.
   - It shows live kcal, protein, carbs, fat and fibre, and the slot change ("Dinner 0 → 261 of 450").
   - A "where this comes from" section names the source.
   - Actions: Add to plate, or Change meal.
   - The chosen amount is remembered for next time.
5. **Review plate.** It lists each item with its amount and kcal, with edit and remove. It shows
   the plate total and macros, and the effect on the slot and the day ("Dinner 605 / 450 · 155
   over", "day 2,005 / 1,900"). From here: + Add more, Save as meal, or **Done · log to Dinner**.
6. Back on Home, the slot card and the ring update.

Not borrowed: HealthifyMe's meal score, which needs a scoring rule we don't have.

Piece counts ("2 appam", "1 ladle") wait until per-piece weights are sourced. Kerala dishes offer
"1 serving" (the recipe's yield ÷ servings) and grams.

## Gym rules shown on the boards

- v1 set types:
  - **1, 2, 3…** working sets
  - **W** warm-up
  - **D** drop set: one set with several weight × reps entries
  - **F** failure
  - **R** rest-pause
  - **A** AMRAP
- A superset is a group, not a set type. RPE and a note are optional on any set.
- Rows are prefilled from last time or the plan, so a set is done in one tap. The rest timer
  starts on ✓. There's no rest between the moves of a superset round.
- Per-exercise and session time come from set timestamps.
- Sets per muscle give helper muscles ½ credit (bench press = 1 chest + ½ shoulders + ½ triceps,
  from the catalog's primary and secondary muscles).

## Logo

The logo kit's SVG masters are in [`logo/`](logo/):

- the symbol (main, small cut, colour variants, app icon, favicon)
- horizontal and stacked lockups
- the wordmark

The mark is a banana leaf whose midrib is a loaded barbell. All files are plain filled paths with no
live text.

- **Colours:** ink `#111113` and signal yellow `#FFD400`, with optional banana green `#1F7A3D`.
- **Approved pairs:** ink on yellow (the app icon), ink on paper, yellow on ink, off-white on ink.
- **Minimum sizes:** the main symbol is 48 px. Below that, use `gritleaf-symbol-small.svg`, down
  to 16 px. The horizontal lockup is at least 140 px wide.
- **Clear space:** a quarter of the symbol's height on every side.
- **Don't** rotate the leaf, recolour the holes, or set GRITLEAF in a live font.

## Open items

- Pieces and ladles as serving units need sourced per-piece weights.
- Timed holds (plank) in gym mode aren't drawn yet.
- A tablet board for dark food and a desktop board for gym aren't drawn. They follow the same tokens.
- The logo may be refined later. Trademark and domain checks are not done.
