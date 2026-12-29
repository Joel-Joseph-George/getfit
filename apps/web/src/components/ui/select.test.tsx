import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Select } from "./select.tsx";

it("is a native select with its label, so phones show their own picker", async () => {
  const onChange = vi.fn();
  render(
    <>
      <label htmlFor="level">Level</label>
      <Select id="level" defaultValue="" onChange={onChange}>
        <option value="">Any</option>
        <option value="beginner">Beginner</option>
      </Select>
    </>,
  );
  await userEvent.selectOptions(screen.getByLabelText("Level"), "Beginner");
  expect(screen.getByLabelText("Level")).toHaveValue("beginner");
  expect(onChange).toHaveBeenCalledOnce();
});
