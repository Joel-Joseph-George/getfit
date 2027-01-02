import { cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { renderPage } from "../test/one-page.tsx";
import { ProfilePage } from "./profile.tsx";

let db: GritleafDB;
let n = 0;
// CI runners are slower than laptops.
configure({ asyncUtilTimeout: 4000 });
afterEach(async () => {
  cleanup();
  await db.delete();
});

const now = () => new Date(2026, 11, 21, 9);

async function setup() {
  db = openDb(`profile-test-${n++}`);
  await renderPage(() => <ProfilePage db={db} now={now} />);
  await screen.findByRole("button", { name: "Get my targets" });
  return userEvent.setup();
}

const pick = (user: UserEvent, name: string) => user.click(screen.getByRole("radio", { name }));
const submit = (user: UserEvent) =>
  user.click(screen.getByRole("button", { name: "Get my targets" }));
const targetRows = () => within(screen.getByRole("list", { name: "Daily targets" }));
const findTarget = async (text: string) =>
  within(await screen.findByRole("list", { name: "Daily targets" })).findByText(text);

async function fillMan(user: UserEvent) {
  await pick(user, "Male");
  await user.type(screen.getByLabelText("Birth date"), "1996-06-15");
  await user.type(screen.getByLabelText("Height (cm)"), "175");
  await user.type(screen.getByLabelText("Weight (kg)"), "70");
  await pick(user, "Active");
  await pick(user, "Maintain");
}

describe("ProfilePage", () => {
  it("onboards a new user with suggested targets, slots and a weight entry", async () => {
    const user = await setup();
    await fillMan(user);
    expect(screen.getByTestId("activity-hint")).toHaveTextContent("training most days");
    await submit(user);

    await screen.findByRole("heading", { name: "Profile and targets" });
    expect(screen.getByTestId("targets-source")).toHaveTextContent("Suggested from your basics");
    expect(targetRows().getByText("2,900 kcal")).toBeInTheDocument();
    expect(targetRows().getByText("112 g")).toBeInTheDocument();
    const slots = within(screen.getByRole("list", { name: "Your meals" }));
    expect(slots.getByText("870 kcal")).toBeInTheDocument();

    const [profile] = await createRepo(db, "profile").list();
    expect(profile).toMatchObject({
      sex: "male",
      height_cm: 175,
      units: "metric",
      goal: "maintain",
    });
    const weights = await createRepo(db, "weight_entry").list();
    expect(weights).toMatchObject([{ date: "2026-12-21", weight_kg: 70 }]);
    expect(await db.outbox.count()).toBe(2);
  });

  it("says what's missing, one thing at a time", async () => {
    const user = await setup();
    const alert = () => screen.getByRole("alert");
    await submit(user);
    expect(alert()).toHaveTextContent("Choose your sex.");
    await pick(user, "Female");
    await submit(user);
    expect(alert()).toHaveTextContent("Enter your birth date.");
    await user.type(screen.getByLabelText("Birth date"), "2015-01-01");
    await submit(user);
    expect(alert()).toHaveTextContent("adults aged 18 to 100");
    await user.clear(screen.getByLabelText("Birth date"));
    await user.type(screen.getByLabelText("Birth date"), "1990-01-01");
    await submit(user);
    expect(alert()).toHaveTextContent("height between 100 and 250 cm");
    await user.type(screen.getByLabelText("Height (cm)"), "160");
    await submit(user);
    expect(alert()).toHaveTextContent("weight between 30 and 300 kg");
    await user.type(screen.getByLabelText("Weight (kg)"), "55");
    await submit(user);
    expect(alert()).toHaveTextContent("Choose how active you are.");
    await pick(user, "Light");
    await submit(user);
    expect(alert()).toHaveTextContent("Choose a goal.");
    await pick(user, "Lose weight");
    await submit(user);
    await screen.findByRole("heading", { name: "Profile and targets" });
  });

  it("takes imperial units and converts what's typed when switching", async () => {
    const user = await setup();
    await user.type(screen.getByLabelText("Height (cm)"), "175");
    await user.type(screen.getByLabelText("Weight (kg)"), "70");
    await pick(user, "lb · ft");
    expect(screen.getByLabelText("Height (ft)")).toHaveValue(5);
    expect(screen.getByLabelText("Height (in)")).toHaveValue(9);
    expect(screen.getByLabelText("Weight (lb)")).toHaveValue(154.3);
    // Choosing the chosen segment again doesn't clear it.
    await pick(user, "lb · ft");
    expect(screen.getByRole("radio", { name: "lb · ft" })).toHaveAttribute("aria-checked", "true");

    await pick(user, "Other");
    await user.type(screen.getByLabelText("Birth date"), "1996-06-15");
    await pick(user, "Very active");
    await pick(user, "Gain weight");
    await submit(user);
    await screen.findByRole("heading", { name: "Profile and targets" });
    const [profile] = await createRepo(db, "profile").list();
    expect(profile).toMatchObject({ units: "imperial", height_cm: 175.3 });
    const [weight] = await createRepo(db, "weight_entry").list();
    expect(weight?.weight_kg).toBe(70);

    // Back to metric from an empty form keeps the fields empty.
    await user.click(screen.getByRole("button", { name: "Edit basics" }));
    await user.clear(screen.getByLabelText("Weight (lb)"));
    await pick(user, "kg · cm");
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue(null);
    expect(screen.getByLabelText("Height (cm)")).toHaveValue(175.3);
  });

  it("lets the user type their own targets and go back to suggested", async () => {
    const user = await setup();
    await fillMan(user);
    await submit(user);
    await user.click(await screen.findByRole("button", { name: "Edit targets" }));

    const kcal = screen.getByLabelText("Calories (kcal)");
    await user.clear(kcal);
    await user.type(kcal, "500");
    await user.click(screen.getByRole("button", { name: "Save targets" }));
    expect(screen.getByRole("alert")).toHaveTextContent("800 to 10,000");
    await user.clear(kcal);
    await user.type(kcal, "2000");
    const fat = screen.getByLabelText("Fat (g)");
    await user.clear(fat);
    await user.type(fat, "-5");
    await user.click(screen.getByRole("button", { name: "Save targets" }));
    expect(screen.getByRole("alert")).toHaveTextContent("can't be negative");
    await user.clear(fat);
    await user.type(fat, "60");
    await user.click(screen.getByRole("button", { name: "Save targets" }));

    await waitFor(() =>
      expect(screen.getByTestId("targets-source")).toHaveTextContent("Your own targets"),
    );
    expect(targetRows().getByText("2,000 kcal")).toBeInTheDocument();
    expect(targetRows().getByText("60 g")).toBeInTheDocument();
    // Slots re-split so they add up to the new day goal.
    expect(
      within(screen.getByRole("list", { name: "Your meals" })).getByText("600 kcal"),
    ).toBeInTheDocument();

    // Changing basics keeps the user's own targets.
    await user.click(screen.getByRole("button", { name: "Edit basics" }));
    await pick(user, "Lose weight");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await findTarget("2,000 kcal")).toBeInTheDocument();
    // The weight didn't change, so no new weight entry.
    expect(await createRepo(db, "weight_entry").list()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Use suggested" }));
    expect(await findTarget("2,400 kcal")).toBeInTheDocument();
    expect(screen.getByTestId("targets-source")).toHaveTextContent("Suggested from your basics");
  });

  it("cancels edits without saving", async () => {
    const user = await setup();
    await fillMan(user);
    await submit(user);
    await user.click(await screen.findByRole("button", { name: "Edit targets" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Edit basics" }));
    await user.clear(screen.getByLabelText("Weight (kg)"));
    await user.type(screen.getByLabelText("Weight (kg)"), "72");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(targetRows().getByText("2,900 kcal")).toBeInTheDocument();
    expect(await createRepo(db, "weight_entry").list()).toHaveLength(1);
  });

  it("logs a new weight when it changes", async () => {
    const user = await setup();
    await fillMan(user);
    await submit(user);
    await user.click(await screen.findByRole("button", { name: "Edit basics" }));
    await user.clear(screen.getByLabelText("Weight (kg)"));
    await user.type(screen.getByLabelText("Weight (kg)"), "80");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await findTarget("128 g")).toBeInTheDocument();
    expect(await createRepo(db, "weight_entry").list()).toHaveLength(2);
  });

  it("says when the profile can't be read or saved", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await setup();
    await fillMan(user);
    db.close(); // Every read and write now fails.
    await submit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your profile wasn't saved.");
    cleanup();
    await renderPage(() => <ProfilePage db={db} now={now} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your profile.");
    log.mockRestore();
  });
});
