import { render, screen, within } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { expect, it } from "vitest";
import { USER_TABLES } from "../data/backup.ts";
import { createAppRouter } from "../router.tsx";

/** Where the note mentions each kind of data that syncs. A new table needs a line here and there. */
const MENTIONS: Record<(typeof USER_TABLES)[number], RegExp> = {
  profile: /your profile/,
  weight_entry: /your weight/,
  measurement: /body measurements/,
  workout_template: /templates/,
  workout_session: /your workouts/,
  workout_set: /your workouts/,
  food_log: /your food diary/,
  custom_food: /own foods/,
  custom_exercise: /own exercises/,
  custom_recipe: /recipes/,
  recipe_ingredient: /recipes/,
  saved_meal: /saved meals/,
  skipped_meal: /skipped/,
  water_log: /water/,
  exercise_note: /notes/,
  health_day: /Apple Health/,
};

it("names every kind of data that syncs, and links to where it can be deleted", async () => {
  const router = createAppRouter(createMemoryHistory({ initialEntries: ["/privacy"] }));
  render(<RouterProvider router={router} />);
  expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
  const text = within(screen.getByRole("main")).getByRole("list").textContent;
  for (const table of USER_TABLES) expect(text, table).toMatch(MENTIONS[table]);
  expect(screen.getByRole("link", { name: "Data on this device" })).toHaveAttribute(
    "href",
    "/data",
  );
  expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
});
