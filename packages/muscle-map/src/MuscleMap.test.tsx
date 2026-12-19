import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MuscleMap } from "./MuscleMap.tsx";

afterEach(cleanup);

const levels = (container: HTMLElement, muscle: string) =>
  [...container.querySelectorAll(`path[data-muscle="${muscle}"]`)].map((p) =>
    p.getAttribute("data-level"),
  );

describe("<MuscleMap> highlight mode", () => {
  it("marks primary and secondary muscles and describes them for screen readers", () => {
    const { container } = render(
      <MuscleMap
        view="front"
        primary={["muscle:chest"]}
        secondary={["muscle:shoulders", "muscle:triceps", "muscle:lats"]}
        names={{ "muscle:chest": "Chest (pecs)" }}
      />,
    );
    expect(new Set(levels(container, "muscle:chest"))).toEqual(new Set(["primary"]));
    expect(new Set(levels(container, "muscle:shoulders"))).toEqual(new Set(["secondary"]));
    expect(new Set(levels(container, "muscle:quadriceps"))).toEqual(new Set(["none"]));
    // Lats aren't drawn on the front, so they're left out of the description.
    expect(
      screen.getByRole("img", {
        name: "Front view. Primary: Chest (pecs). Secondary: Shoulders, Triceps.",
      }),
    ).toBeTruthy();
  });

  it("never lists a muscle as both primary and secondary", () => {
    render(<MuscleMap view="back" primary={["muscle:lats"]} secondary={["muscle:lats"]} />);
    expect(screen.getByRole("img").getAttribute("aria-labelledby")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Back view. Primary: Lats." })).toBeTruthy();
  });

  it("says when nothing is highlighted, and outline shapes carry no muscle", () => {
    const { container } = render(<MuscleMap view="back" />);
    expect(screen.getByRole("img", { name: "Back view. No muscles highlighted." })).toBeTruthy();
    const outline = [...container.querySelectorAll("path")].filter((p) => !p.dataset.muscle);
    expect(outline.length).toBeGreaterThan(0);
    expect(outline.every((p) => !p.dataset.level)).toBe(true);
  });

  it("uses themeable colours", () => {
    const { container } = render(<MuscleMap view="front" primary={["muscle:chest"]} />);
    const chest = container.querySelector<SVGPathElement>('path[data-muscle="muscle:chest"]');
    expect(chest?.style.fill).toContain("--mm-primary");
  });
});

describe("<MuscleMap> heat mode", () => {
  it("shades muscles relative to the busiest one and lists them busiest first", () => {
    const { container } = render(
      <MuscleMap
        view="back"
        heat={{ "muscle:lats": 12, "muscle:glutes": 3, "muscle:chest": 9, "muscle:traps": 0 }}
      />,
    );
    expect(new Set(levels(container, "muscle:lats"))).toEqual(new Set(["heat-4"]));
    expect(new Set(levels(container, "muscle:glutes"))).toEqual(new Set(["heat-1"]));
    expect(new Set(levels(container, "muscle:traps"))).toEqual(new Set(["heat-0"]));
    // Chest (front only) still sets nothing here but the scale comes from all muscles.
    expect(screen.getByRole("img", { name: "Back view. Lats: 12, Glutes: 3." })).toBeTruthy();
  });

  it("ignores non-finite values and says when nothing was worked", () => {
    render(<MuscleMap view="front" heat={{ "muscle:chest": Number.NaN }} />);
    expect(screen.getByRole("img", { name: "Front view. No muscles worked." })).toBeTruthy();
  });
});
