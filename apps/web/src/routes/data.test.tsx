import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteUserData } from "../data/backup.ts";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import * as files from "../lib/download.ts";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { renderPage } from "../test/one-page.tsx";
import { DataPage } from "./data.tsx";

let db: GritleafDB;
let n = 0;
const onDeleted = vi.fn();
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  onDeleted.mockClear();
  localStorage.clear();
  await db.delete();
});

async function setup(fetch: typeof globalThis.fetch, address?: string) {
  vi.stubGlobal("fetch", fetch);
  db = openDb(`page-test-${n++}`);
  await renderPage(
    () => (
      <DataPage
        db={db}
        baseUrl="/catalog/"
        now={() => new Date(2026, 11, 25, 9)}
        onDeleted={onDeleted}
      />
    ),
    address,
  );
  await screen.findByRole("group", { name: "Keep your data" });
  return userEvent.setup();
}

describe("DataPage", () => {
  it("starts with the Home Screen steps after Show me how, and else with the backup", async () => {
    const first = () => screen.getAllByRole("heading", { level: 3 })[0];
    await setup(offlineFetch, "/data#install");
    expect(first()).toHaveTextContent("Install Gritleaf");
    expect(screen.getAllByRole("group", { name: "Install Gritleaf" })).toHaveLength(1);
    cleanup();
    await setup(offlineFetch, "/data");
    expect(first()).not.toHaveTextContent("Install Gritleaf");
    expect(screen.getAllByRole("group", { name: "Install Gritleaf" })).toHaveLength(1);
  });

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
        "The library is not available offline yet",
      ),
    );
    expect(screen.queryByLabelText("Search foods and exercises")).toBeNull();
  });

  it("exports, restores and reports what happened", async () => {
    const save = vi.spyOn(files, "download").mockImplementation(() => {});
    const user = await setup(offlineFetch);
    const status = screen.getByTestId("backup-status");
    await user.click(screen.getByRole("button", { name: "Export backup" }));
    await waitFor(() => expect(status).toHaveTextContent("There's nothing to export yet."));
    expect(save).not.toHaveBeenCalled();

    await createRepo(db, "weight_entry").add({ date: "2026-12-25", weight_kg: 77 });
    await user.click(screen.getByRole("button", { name: "Export backup" }));
    await waitFor(() => expect(status).toHaveTextContent("Exported 1 record."));
    const [blob, name] = save.mock.calls[0]!;
    expect(name).toBe("gritleaf-2026-12-25.json");
    await user.click(screen.getByRole("button", { name: "Export for spreadsheets" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]![1]).toBe("gritleaf-2026-12-25-csv.zip");

    const file = new File([await blob.text()], name, { type: "application/json" });
    const input = screen.getByLabelText("Backup file");
    await user.upload(input, file);
    await waitFor(() => expect(status).toHaveTextContent("already here"));
    await deleteUserData(db);
    await user.upload(input, file);
    await waitFor(() => expect(status).toHaveTextContent("Restored 1 record."));
    await waitFor(() => expect(screen.getByTestId("outbox-count")).toHaveTextContent("sync: 1"));

    await user.upload(input, new File(["{}"], "x.json", { type: "application/json" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't a Gritleaf backup");
    expect(status).toBeEmptyDOMElement();
  });

  it("deletes only after a yes, with this device's settings", async () => {
    const user = await setup(offlineFetch);
    await createRepo(db, "weight_entry").add({ date: "2026-12-25", weight_kg: 77 });
    localStorage.setItem("gritleaf-theme", "dark");
    await user.click(screen.getByRole("button", { name: "Delete my data" }));
    await user.click(await screen.findByRole("button", { name: "Keep my data" }));
    expect(await db.weight_entry.count()).toBe(1);

    await user.click(screen.getByRole("button", { name: "Delete my data" }));
    await user.click(await screen.findByRole("button", { name: "Delete everything" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
    expect(await db.weight_entry.count()).toBe(0);
    expect(localStorage.getItem("gritleaf-theme")).toBeNull();
  });

  it("says when exporting, restoring or deleting fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await setup(offlineFetch);
    vi.spyOn(db, "transaction").mockRejectedValue(new Error("closed"));
    await user.click(screen.getByRole("button", { name: "Export backup" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The export didn't work");
    const empty = '{"app":"gritleaf","format":1,"tables":{}}';
    await user.upload(screen.getByLabelText("Backup file"), new File([empty], "x.json"));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("The backup wasn't restored"),
    );
    await user.click(screen.getByRole("button", { name: "Delete my data" }));
    await user.click(await screen.findByRole("button", { name: "Delete everything" }));
    expect(await screen.findByText(/Nothing was deleted/)).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
