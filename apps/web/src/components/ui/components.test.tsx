import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { cn } from "../../lib/utils.ts";
import { Bar, barParts } from "./bar.tsx";
import { Button } from "./button.tsx";
import { Ring } from "./ring.tsx";
import { Stepper, stepValue } from "./stepper.tsx";

describe("cn", () => {
  it("lets the later class win and keeps our size and colour classes apart", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("text-body", "text-muted")).toBe("text-body text-muted");
    expect(cn("text-body", "text-row")).toBe("text-row");
  });
});

describe("barParts", () => {
  it("fills up to the goal", () => {
    expect(barParts(45, 100)).toEqual({ fill: 0.45, over: 0 });
    expect(barParts(100, 100)).toEqual({ fill: 1, over: 0 });
  });
  it("hatches the part over the goal at the end", () => {
    expect(barParts(125, 100)).toEqual({ fill: 0.8, over: 0.2 });
  });
  it("is empty for nothing eaten or no goal", () => {
    expect(barParts(0, 100)).toEqual({ fill: 0, over: 0 });
    expect(barParts(50, 0)).toEqual({ fill: 0, over: 0 });
    expect(barParts(Number.NaN, 100)).toEqual({ fill: 0, over: 0 });
  });
});

describe("Ring", () => {
  const arcs = () =>
    [...screen.getByRole("img").querySelectorAll("circle")].map((c) =>
      c.getAttribute("stroke-dasharray"),
    );
  it("draws the track, then the part eaten", () => {
    const { rerender } = render(
      <Ring value={0} goal={2000} label="0 of 2,000 kcal">
        0
      </Ring>,
    );
    expect(screen.getByRole("img", { name: "0 of 2,000 kcal" })).toBeInTheDocument();
    expect(arcs()).toEqual([null]);
    rerender(
      <Ring value={500} goal={2000} label="500 of 2,000 kcal">
        500
      </Ring>,
    );
    expect(arcs()).toEqual([null, "0.25 1"]);
    expect(screen.queryByTestId("ring-over")).toBeNull();
  });
  it("hatches the part over the goal, starting where the goal ends", () => {
    render(
      <Ring value={2500} goal={2000} label="Over">
        2,500
      </Ring>,
    );
    expect(arcs()).toEqual([null, "0.8 1", "0.2 1"]);
    expect(screen.getByTestId("ring-over")).toHaveAttribute("stroke-dashoffset", "-0.8");
  });
});

describe("Bar", () => {
  it("is a labelled progress bar with no hatching under the goal", () => {
    render(<Bar label="Lunch" value={45} goal={100} />);
    const bar = screen.getByRole("progressbar", { name: "Lunch" });
    expect(bar).toHaveAttribute("aria-valuetext", "45 of 100");
    expect(screen.queryByTestId("bar-over")).toBeNull();
  });
  it("hatches the amount over", () => {
    render(<Bar label="Lunch" value={110} goal={100} size="lg" met />);
    expect(screen.getByTestId("bar-over")).toHaveClass("hatch");
  });
  it("copes with a zero goal", () => {
    render(<Bar label="Empty" value={0} goal={0} size="sm" />);
    expect(screen.getByRole("progressbar", { name: "Empty" })).toBeInTheDocument();
  });
});

describe("stepValue", () => {
  it("steps and clamps", () => {
    expect(stepValue(26, 2, 0, 500)).toBe(28);
    expect(stepValue(1, -2, 0, 500)).toBe(0);
    expect(stepValue(499, 2, 0, 500)).toBe(500);
  });
  it("has no float noise", () => {
    expect(stepValue(0.1, 0.2, 0, 10)).toBe(0.3);
    expect(stepValue(1.5, -0.25, 0, 10)).toBe(1.25);
  });
});

describe("Stepper", () => {
  function Harness() {
    const [kg, setKg] = useState(2);
    return <Stepper label="kg" unit="kg" value={kg} onChange={setKg} step={2} min={0} max={4} />;
  }

  it("steps with − and +, and disables at the limits", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const group = screen.getByRole("group", { name: "kg" });
    const less = screen.getByRole("button", { name: "Less kg" });
    const more = screen.getByRole("button", { name: "More kg" });
    expect(group).toHaveTextContent("2kg");
    await user.click(more);
    expect(group).toHaveTextContent("4kg");
    expect(more).toBeDisabled();
    await user.click(less);
    await user.click(less);
    expect(group).toHaveTextContent("0kg");
    expect(less).toBeDisabled();
  });

  it("works with defaults and a custom format", () => {
    render(<Stepper label="reps" value={9} onChange={() => {}} format={(v) => `${v}×`} />);
    expect(screen.getByRole("group", { name: "reps" })).toHaveTextContent("9×");
  });
});

describe("Button", () => {
  it("renders as its child with asChild", () => {
    render(
      <Button asChild variant="tertiary">
        <a href="/x">Edit meal slots</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Edit meal slots" })).toHaveAttribute(
      "data-slot",
      "button",
    );
  });
});
