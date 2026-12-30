import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
import { AppleHealthPage } from "./apple-health.tsx";

const ASHA = { id: "u1", name: "Asha", email: "a@b.c" };
const KEY = "gritleaf_health_test";

/** The server's side: what it would answer, and what it was asked. */
let server: { status: number; link: object; asked: string[] };

beforeEach(() => {
  localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
  server = { status: 200, link: { connected: false, received_at: null }, asked: [] };
  vi.stubGlobal("fetch", (url: string, { method }: RequestInit) => {
    if (url === "/api/auth/refresh")
      return Promise.resolve(Response.json({ access_token: "t", expires_in: 900, user: ASHA }));
    server.asked.push(`${method} ${url}`);
    const answer = method === "GET" ? server.link : method === "PUT" ? { key: KEY } : {};
    return Promise.resolve(Response.json(answer, { status: server.status }));
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function show() {
  const router = createRouter({
    routeTree: createRootRoute({ component: AppleHealthPage }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const view = render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: "Apple Health" });
  return view;
}
const click = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));
const inSheet = async (name: string) =>
  userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

it("makes a key and copies it", async () => {
  const user = userEvent.setup();
  await show();
  expect(await screen.findByText("Not connected.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Make a key" }));
  expect(await screen.findByLabelText("Your key")).toHaveValue(KEY);
  expect(screen.getByText("Key made. No numbers have come with it yet.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Copy key" }));
  expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  expect(await navigator.clipboard.readText()).toBe(KEY);
});

it("says so when the key can't be copied", async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("not allowed"));
  await show();
  await user.click(await screen.findByRole("button", { name: "Make a key" }));
  await user.click(await screen.findByRole("button", { name: "Copy key" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Copying didn't work.");
});

it("shows when numbers last came, and asks before replacing the key", async () => {
  server.link = { connected: true, received_at: "2026-12-30T08:15:00.000Z" };
  await show();
  expect(await screen.findByText(/^Last numbers came 30 Dec 2026/)).toBeInTheDocument();
  await click("Make a new key");
  await inSheet("Cancel");
  expect(server.asked).toEqual(["GET /api/health-data"]);
  await click("Make a new key");
  await inSheet("Make a new key");
  expect(await screen.findByLabelText("Your key")).toHaveValue(KEY);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("disconnects, and says when that didn't work", async () => {
  server.link = { connected: true, received_at: null };
  await show();
  await click("Disconnect");
  server.status = 500;
  await inSheet("Disconnect");
  expect(await screen.findByRole("alert")).toHaveTextContent("Apple Health is still connected.");
  server.status = 200;
  await inSheet("Disconnect");
  expect(await screen.findByText("Not connected.")).toBeInTheDocument();
  expect(server.asked.at(-1)).toBe("DELETE /api/health-data");
});

it("can try again when the connection doesn't load", async () => {
  server.status = 500;
  await show();
  expect(await screen.findByRole("alert")).toHaveTextContent("The connection didn't load.");
  server.status = 200;
  await click("Try again");
  expect(await screen.findByText("Not connected.")).toBeInTheDocument();
});

it("doesn't trust an answer it doesn't know", async () => {
  server.link = { hello: "there" };
  await show();
  expect(await screen.findByRole("alert")).toHaveTextContent("The connection didn't load.");
});

it("asks to sign in first", async () => {
  localStorage.clear();
  await show();
  expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/account");
  expect(server.asked).toEqual([]);
});

it("gives an iPhone the shortcut, and sends others to their iPhone", async () => {
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
  const view = await show();
  const link = await screen.findByRole("link", { name: "Download the shortcut" });
  expect(link).toHaveAttribute("href", "/Gritleaf%20Health.shortcut");
  view.unmount();
  agent.mockReturnValue("Linux");
  await show();
  expect(await screen.findByText(/^This needs an iPhone/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Download the shortcut" })).toBeNull();
});

it("opens the download in Safari from the installed app, which would show a blank page", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("standalone") }));
  await show();
  expect(await screen.findByRole("link", { name: "Download the shortcut" })).toHaveAttribute(
    "href",
    `x-safari-${location.origin}/Gritleaf%20Health.shortcut`,
  );
});
