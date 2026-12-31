import "fake-indexeddb/auto";
import { act, render, screen } from "@testing-library/react";
import { createMemoryHistory } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { openAhead } from "./db-slow.ts";
import { openDb } from "./db.ts";

afterEach(() => vi.restoreAllMocks());

const message = () => screen.queryByText(/If Gritleaf is open in other tabs, close them/);

it("asks to close the other tabs while a sleeping one holds the old database", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const name = "slow-test";
  // Like a sleeping tab: it has an older version open and doesn't react.
  const old = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error!);
  });
  render(<App history={createMemoryHistory({ initialEntries: ["/privacy"] })} />);
  await screen.findByRole("heading", { name: "Privacy" });
  expect(message()).not.toBeInTheDocument();

  const db = openDb(name);
  const opened = openAhead(db, 20);
  expect(
    await screen.findByText(/If Gritleaf is open in other tabs, close them/),
  ).toBeInTheDocument();
  old.close();
  await act(() => opened);
  expect(message()).not.toBeInTheDocument();
  expect(db.isOpen()).toBe(true);
  await db.delete();
});

it("leaves a database that can't open to the page that reads it", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const db = openDb("broken-test");
  vi.spyOn(db, "open").mockRejectedValue(new Error("broken"));
  await expect(openAhead(db)).resolves.toBeUndefined();
  expect(error).toHaveBeenCalled();
});
