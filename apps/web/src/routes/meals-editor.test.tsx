import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MealsEditor } from "./meals-editor.tsx";

afterEach(cleanup);

function setup() {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  render(
    <MealsEditor
      initial={[
        { name: "Breakfast", kcal: 500 },
        { name: "Lunch", kcal: 700 },
        { name: "Dinner", kcal: 800 },
      ]}
      dayKcal={2000}
      onSave={onSave}
      onCancel={onCancel}
    />,
  );
  return { user: userEvent.setup(), onSave, onCancel };
}
const save = () => screen.getByRole("button", { name: "Save meals" });
const press = (name: string) => screen.getByRole("button", { name });
const kcal = (meal: string) => screen.getByLabelText(`Calories for ${meal}`);

describe("MealsEditor", () => {
  it("shares out a removed meal's calories, after renaming and moving", async () => {
    const { user, onSave } = setup();
    const lunch = screen.getByLabelText("Name of meal 2");
    await user.clear(lunch);
    await user.type(lunch, "Brunch");
    await user.click(press("Move Brunch down"));
    await user.click(press("Move Brunch up"));
    await user.click(press("Move Dinner up"));
    expect(press("Move Breakfast up")).toBeDisabled();
    expect(press("Move Brunch down")).toBeDisabled();

    await user.click(press("Remove Breakfast"));
    expect(screen.getByRole("status")).toHaveTextContent("500 kcal of your day isn't in a meal");
    expect(screen.getByText("1,500 of 2,000 kcal")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.click(press("Share it out evenly"));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await user.click(save());
    expect(onSave).toHaveBeenCalledWith(
      [
        { was: "Dinner", name: "Dinner", kcal: 1050 },
        { was: "Lunch", name: "Brunch", kcal: 950 },
      ],
      2000,
    );
  });

  it("adds a meal, and takes its calories off the others", async () => {
    const { user, onSave } = setup();
    await user.click(press("Add a meal"));
    expect(screen.getByLabelText("Name of meal 4")).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("at least 10 kcal");
    await user.type(kcal("new meal"), "300");
    expect(screen.getByRole("status")).toHaveTextContent("300 kcal over your day goal");
    await user.click(press("Take it off evenly"));
    // Without a name it can't be saved.
    await user.click(save());
    expect(screen.getByRole("alert")).toHaveTextContent("Give every meal a name");
    expect(onSave).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Name of meal 4"), "Pre-workout");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(save());
    expect(onSave.mock.calls[0]![0]).toEqual([
      { was: "Breakfast", name: "Breakfast", kcal: 400 },
      { was: "Lunch", name: "Lunch", kcal: 600 },
      { was: "Dinner", name: "Dinner", kcal: 700 },
      { was: undefined, name: "Pre-workout", kcal: 300 },
    ]);
  });

  it("can change the day goal instead, but not to one that's too small", async () => {
    const { user, onSave } = setup();
    await user.clear(kcal("Dinner"));
    await user.type(kcal("Dinner"), "600");
    await user.click(press("Make the day 1,800"));
    expect(screen.getByText("1,800 of 1,800 kcal")).toBeInTheDocument();
    await user.click(save());
    expect(onSave.mock.calls[0]![1]).toBe(1800);

    await user.click(press("Remove Breakfast"));
    await user.click(press("Remove Lunch"));
    expect(screen.queryByRole("button", { name: /Make the day/ })).not.toBeInTheDocument();
    expect(press("Remove Dinner")).toBeDisabled();
  });

  it("stops at 12 meals and can be cancelled", async () => {
    const { user, onCancel } = setup();
    for (let i = 0; i < 9; i++) await user.click(press("Add a meal"));
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.queryByRole("button", { name: "Add a meal" })).not.toBeInTheDocument();
    await user.click(press("Cancel"));
    expect(onCancel).toHaveBeenCalled();
  });
});
