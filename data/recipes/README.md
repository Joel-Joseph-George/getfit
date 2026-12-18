# Recipes

Dish nutrition is **computed, never typed in**. Each dish is a YAML file listing
ingredient weights taken from a cited published recipe. The pipeline looks the
ingredients up in the catalog (IFCT, USDA…) and calculates per-100 g values and
portion sizes.

```
data/recipes/<collection>/
  collection.yaml   # who publishes these recipes, id prefix, cuisine
  puttu.yaml        # one dish per file; the file name becomes its id
```

Build all collections into `data/catalog/parts/<collection>.json`:

```bash
pnpm catalog:build:recipes
```

## A recipe file

```yaml
name: Puttu
nameMl: പുട്ട് # optional, searchable
aliases: [Ari puttu] # other names people search for
category: Breakfast
reference: # where the amounts come from (https only)
  title: "Kerala puttu — Example Kitchen"
  url: https://example.org/puttu
ingredients:
  - food: food:usda:169714 # Rice flour, white  (ids from data/catalog/parts/*.json)
    grams: 250
  - food: food:ifct:h007 # Coconut, fresh
    grams: 80
    note: grated
cookedYieldG: 480 # optional: weight after cooking, if water is lost
portions:
  - id: piece
    label: 1 piece (cylinder)
    count: 4 # the recipe makes 4 → grams = yield ÷ 4
    default: true
  - id: cup
    label: 1 cup, crumbled
    grams: 120 # or a weight stated by the reference
notes: Optional remarks shown with the dish.
```

## Rules

- **Amounts come from the reference.** Convert cups and spoons to grams with the
  ingredient's own USDA/IFCT portion weights, and note any conversion in `note`.
- **List water.** Water absorbed while cooking (rice, batters, steaming) is an
  ingredient (`food:usda:173647`, tap water). Without `cookedYieldG`, the dish weighs
  the same as its ingredients. A yield heavier than the ingredients is rejected.
- **Water loss** (frying, reducing a curry) is entered as `cookedYieldG`, but only when
  the reference states the final weight or volume. Otherwise leave it out.
- **Unknown stays unknown.** If any ingredient lacks fibre, sugar or sodium, the dish
  shows that nutrient as unknown, not 0.
- The validator recomputes every dish from its recipe, so a hand-edited number in the
  generated part fails CI.
