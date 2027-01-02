import { expect, it } from "vitest";
import { lastPage, rememberPage } from "./last-page.ts";

it("remembers the page before You and Send feedback", () => {
  expect(lastPage()).toBeUndefined();
  rememberPage("/gym/workouts/$sessionId");
  for (const page of ["/you", "/feedback", undefined]) rememberPage(page);
  expect(lastPage()).toBe("/gym/workouts/$sessionId");
});
