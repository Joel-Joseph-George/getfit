import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { DataPage } from "./data.tsx";

let db: GritleafDB;
let n = 0;
afterEach(async () => {
  vi.unstubAllGlobals();
  await db.delete();
});

async function setup(fetch: typeof globalThis.fetch) {
  vi.stubGlobal("fetch", fetch);
  db = openDb(`page-test-${n++}`);
  render(<DataPage db={db} baseUrl="/catalog/" />);
  return userEvent.setup();
}

describe("DataPage", () => {
  it("shows the catalog and searches it", async () => {
    const user = await setup(serveBundle(await fixtureBundle(3)).fetch);
    expect(screen.getByTestId("catalog-status")).toHaveTextContent("Loading catalog…");
    // 1 exercise + 2 foods first, then water from the lazy chunk.
    await waitFor(() =>
      expect(screen.getByTestId("catalog-status")).toHaveTextContent(
        "Version 3 · 4 items · up to date",
      ),
    );
    await user.type(screen.getByLabelText("Search foods and exercises"), "bench");
    const results = screen.getByRole("list", { name: "Search results" });
    expect(within(results).getByText(/Barbell Bench Press/)).toBeInTheDocument();
  });

  it("says when the catalog isn't on the device yet", async () => {
    await setup(offlineFetch);
    await waitFor(() =>
      expect(screen.getByTestId("catalog-status")).toHaveTextContent(
        "Catalog not available offline yet",
      ),
    );
    expect(screen.queryByLabelText("Search foods and exercises")).toBeNull();
  });

  it("adds, edits and deletes weight entries, counting outbox changes", async () => {
    const user = await setup(offlineFetch);
    const list = screen.getByRole("list", { name: "Weight entries" });
    const outbox = screen.getByTestId("outbox-count");
    await waitFor(() => expect(outbox).toHaveTextContent("Changes waiting to sync: 0"));

    await user.clear(screen.getByLabelText("Date"));
    await user.type(screen.getByLabelText("Date"), "2026-12-21");
    // Nothing happens without a weight.
    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.type(screen.getByLabelText("Weight (kg)"), "72.5");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await within(list).findByText("2026-12-21 · 72.5 kg")).toBeInTheDocument();
    // The count refreshes just after the list does.
    await waitFor(() => expect(outbox).toHaveTextContent("Changes waiting to sync: 1"));

    await user.click(screen.getByRole("button", { name: "Edit 2026-12-21" }));
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue(72.5);
    await user.clear(screen.getByLabelText("Weight (kg)"));
    await user.type(screen.getByLabelText("Weight (kg)"), "72");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await within(list).findByText("2026-12-21 · 72 kg")).toBeInTheDocument();
    await waitFor(() => expect(outbox).toHaveTextContent("Changes waiting to sync: 2"));

    await user.click(screen.getByRole("button", { name: "Delete 2026-12-21" }));
    await waitFor(() => expect(within(list).queryByText(/2026-12-21/)).toBeNull());
    await waitFor(() => expect(outbox).toHaveTextContent("Changes waiting to sync: 3"));
  });
});
