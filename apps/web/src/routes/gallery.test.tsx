import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "../theme/ThemeProvider.tsx";
import { GalleryPage } from "./gallery.tsx";

const renderGallery = () =>
  render(
    <ThemeProvider>
      <GalleryPage />
    </ThemeProvider>,
  );

describe("Component gallery", () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it("shows every component section", () => {
    renderGallery();
    for (const name of [
      "Type",
      "Colours",
      "Buttons",
      "Chips",
      "Bars",
      "Cards",
      "Form",
      "Choices",
      "Stepper",
      "Tabs",
      "Bottom sheet",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
  });

  it("previews light, dark and Gym without changing the app theme", async () => {
    const user = userEvent.setup();
    renderGallery();
    const gallery = screen.getByTestId("gallery");
    const preview = screen.getByTestId("gallery-preview");
    expect(gallery.parentElement).toHaveAttribute("data-theme", "light");
    for (const [label, theme] of [
      ["Gym", "gym"],
      ["Dark", "dark"],
      ["Light", "light"],
    ] as const) {
      await user.click(within(preview).getByRole("radio", { name: label }));
      expect(gallery.parentElement).toHaveAttribute("data-theme", theme);
    }
    // Pressing the current one again keeps it.
    await user.click(within(preview).getByRole("radio", { name: "Light" }));
    expect(gallery.parentElement).toHaveAttribute("data-theme", "light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("its controls work", async () => {
    const user = userEvent.setup();
    renderGallery();
    const fractions = screen.getByRole("radiogroup", { name: "How much" });
    await user.click(within(fractions).getByRole("radio", { name: "2" }));
    expect(within(fractions).getByRole("radio", { name: "2" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(within(fractions).getByRole("radio", { name: "2" }));
    expect(within(fractions).getByRole("radio", { name: "2" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const unit = screen.getByRole("radiogroup", { name: "Unit" });
    await user.click(within(unit).getByRole("radio", { name: "grams" }));
    await user.click(within(unit).getByRole("radio", { name: "grams" }));
    expect(within(unit).getByRole("radio", { name: "grams" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    const remind = screen.getByRole("switch", { name: "Remind me" });
    await user.click(remind);
    expect(remind).toBeChecked();
    await user.click(screen.getByRole("switch", { name: "Macro split" }));
    expect(screen.getByRole("switch", { name: "Macro split" })).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "More kg" }));
    expect(screen.getByRole("group", { name: "kg" })).toHaveTextContent("28kg");

    await user.click(screen.getByRole("tab", { name: "Recent" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Recently logged foods.");
  });

  it("opens and closes the bottom sheet", async () => {
    const user = userEvent.setup();
    renderGallery();
    await user.click(screen.getByRole("button", { name: "Open sheet" }));
    const sheet = screen.getByRole("dialog", { name: "Set type" });
    expect(sheet).toHaveAccessibleDescription("Pick a type for this set");
    await user.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
