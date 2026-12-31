import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { LineChart } from "./line-chart.tsx";

const points = [
  { date: "2026-12-01", value: 80 },
  { date: "2026-12-06", value: 78 },
  { date: "2026-12-11", value: 77 },
];
const base = {
  from: "2026-12-01",
  to: "2026-12-11",
  label: "Weight",
  format: (n: number) => `${n} kg`,
  formatDate: (d: string) => d.slice(-2),
};
const readout = () => screen.getByTestId("chart-readout");

describe("LineChart", () => {
  it("places points by date and value, and reads out the latest", () => {
    render(<LineChart {...base} points={points} />);
    // Ticks 77, 78, 79, 80.
    expect(screen.getByTestId("chart-line").getAttribute("d")).toMatch(
      /^M0 0L50 66\.6\d*L100 100$/,
    );
    expect(readout()).toHaveTextContent("11 77 kg");
  });

  it("reads out any point with the arrow keys, and goes back when left", async () => {
    const user = userEvent.setup();
    render(
      <LineChart
        {...base}
        points={points}
        trend={points.map((p) => ({ ...p, value: p.value + 1 }))}
        trendLabel="average"
        valueLabel="Each day"
      />,
    );
    const chart = screen.getByRole("slider", { name: "Weight" });
    await user.tab();
    expect(chart).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(chart).toHaveAttribute("aria-valuetext", "06: 78 kg, average 79 kg");
    expect(readout()).toHaveTextContent("06 78 kg · average 79 kg");
    await user.keyboard("{Home}{ArrowLeft}");
    expect(readout()).toHaveTextContent("01 80 kg");
    await user.keyboard("{End}{ArrowRight}x");
    expect(readout()).toHaveTextContent("11 77 kg");
    await user.keyboard("{Home}");
    await user.tab();
    expect(readout()).toHaveTextContent("11 77 kg");
  });

  it("draws a goal, and makes room for one far from the points", () => {
    const trend = { trend: points, trendLabel: "average", valueLabel: "Each day" };
    const { rerender } = render(<LineChart {...base} {...trend} points={points} />);
    expect(screen.queryByTestId("chart-goal")).not.toBeInTheDocument();
    rerender(<LineChart {...base} {...trend} points={points} goal={70} />);
    // Ticks 70, 75, 80.
    expect(screen.getByTestId("chart-goal")).toHaveAttribute("d", "M0 100H100");
    expect(screen.getByText("Goal 70 kg")).toBeInTheDocument();
  });

  it("snaps to the nearest point under a pointer", () => {
    render(<LineChart {...base} points={points} />);
    const chart = screen.getByRole("slider");
    chart.getBoundingClientRect = () => ({ left: 100, width: 200 }) as DOMRect;
    fireEvent.pointerMove(chart, { clientX: 190 }); // 45%
    expect(readout()).toHaveTextContent("06 78 kg");
    fireEvent.pointerLeave(chart);
    expect(readout()).toHaveTextContent("11 77 kg");
  });

  it("draws a single point on a single day", () => {
    render(<LineChart {...base} to="2026-12-01" points={points.slice(0, 1)} />);
    expect(screen.getByTestId("chart-line").getAttribute("d")).toBe("M0 50");
  });
});
