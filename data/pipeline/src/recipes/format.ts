/**
 * Hand-written recipe files (`data/recipes/<collection>/*.yaml`).
 *
 * Nutrition is never typed in: it is computed from the ingredient weights,
 * which must come from a cited published recipe (`reference`). See
 * data/recipes/README.md for how to write one.
 */
import { Cuisine, FoodId, Source } from "@getfit/catalog";
import { z } from "zod";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = z.string().trim().min(1);

/** `collection.yaml`: who publishes the recipes and how their ids look. */
export const CollectionFile = z.strictObject({
  source: Source,
  /** Dish ids become `food:<foodPrefix>:<file name>`. */
  foodPrefix: z.string().regex(SLUG),
  cuisine: Cuisine,
});
export type CollectionFile = z.infer<typeof CollectionFile>;

export const RecipePortion = z
  .strictObject({
    id: z.string().regex(SLUG, "must be a lowercase slug"),
    label: text,
    /** Weight of one portion, when the reference states it. */
    grams: z.number().positive().finite().optional(),
    /** How many of these the whole recipe makes (grams = yield / count). */
    count: z.number().positive().finite().optional(),
    default: z.boolean().default(false),
    /** Where the weight or count comes from (quote the reference). */
    note: text.optional(),
  })
  .refine((p) => (p.grams === undefined) !== (p.count === undefined), {
    message: "give exactly one of grams or count",
  });

export const RecipeFile = z.strictObject({
  name: text,
  nameMl: text.optional(),
  aliases: z.array(text).default([]),
  category: text,
  /** The published recipe the ingredient amounts come from. */
  reference: z.strictObject({
    title: text,
    url: z.url({ protocol: /^https$/ }),
  }),
  ingredients: z
    .array(
      z.strictObject({
        food: FoodId,
        grams: z.number().positive().finite(),
        note: text.optional(),
      }),
    )
    .min(1),
  /** Weight of the finished dish when it differs from the raw ingredients (water loss). */
  cookedYieldG: z.number().positive().finite().optional(),
  portions: z.array(RecipePortion).min(1),
  notes: text.optional(),
});
export type RecipeFile = z.infer<typeof RecipeFile>;
