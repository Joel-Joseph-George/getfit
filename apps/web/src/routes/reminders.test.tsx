import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/auth.tsx";
import { createSession, USER_KEY } from "../auth/session.ts";
import { getDb } from "../data/db.ts";
import { fakePush, removeFakePush } from "../test/fake-push.ts";
import { RemindersPage } from "./reminders.tsx";

let push: ReturnType<typeof fakePush>;

beforeEach(() => {
  localStorage.setItem(USER_KEY, JSON.stringify({ id: "u1", name: "Asha", email: "a@b.c" }));
  push = fakePush();
  const answer = globalThis.fetch;
  // The page checks who is signed in as well.
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url === "/api/auth/refresh"
      ? Promise.resolve(
          new Response(
            JSON.stringify({
              access_token: "t",
              expires_in: 900,
              user: createSession().getUser(),
            }),
          ),
        )
      : answer(url, init),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  removeFakePush();
  vi.restoreAllMocks();
  localStorage.clear();
  await getDb().meta.clear();
});

async function show() {
  const router = createRouter({
    routeTree: createRootRoute({ component: RemindersPage }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const view = render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: "Reminders" });
  return view;
}
const card = (name: string) => within(screen.getByRole("group", { name }));
const turnOn = async (name: string) =>
  userEvent.click(await screen.findByRole("switch", { name: `${name} reminders` }));
const saveButton = () => screen.getByRole("button", { name: "Save reminders" });

it("turns reminders on, and shows them again next time", async () => {
  const view = await show();
  await turnOn("Workouts");
  fireEvent.change(card("Workouts").getByLabelText("Time"), { target: { value: "17:15" } });
  await userEvent.click(card("Workouts").getByRole("button", { name: "Friday" }));
  await userEvent.click(saveButton());
  expect(await screen.findByText("Saved. This device will remind you.")).toBeInTheDocument();
  expect(push.asked.at(-1)!.body!.minutes).toHaveLength(2);
  view.unmount();

  await show();
  expect(await screen.findByLabelText("Time")).toHaveValue("17:15");
  expect(card("Workouts").getByRole("button", { name: "Friday" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await turnOn("Workouts");
  await userEvent.click(saveButton());
  expect(await screen.findByText("Saved. Reminders are off here.")).toBeInTheDocument();
});

it("needs a time and a day", async () => {
  await show();
  await turnOn("Weight");
  await userEvent.click(card("Weight").getByRole("button", { name: "Monday" }));
  await userEvent.click(saveButton());
  expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one day for weight.");
  await userEvent.click(card("Weight").getByRole("button", { name: "Tuesday" }));
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(card("Weight").getByLabelText("Time"), { target: { value: "" } });
  await userEvent.click(saveButton());
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a time for weight.");
  expect(push.asked).toEqual([]);
});

it("says why saving didn't work", async () => {
  await show();
  await turnOn("Food");
  push.answer = "denied";
  await userEvent.click(saveButton());
  expect(await screen.findByRole("alert")).toHaveTextContent("Notifications are turned off");
  push.answer = "granted";
  push.status = 500;
  await userEvent.click(saveButton());
  expect(await screen.findByText(/Your reminders weren't saved/)).toBeInTheDocument();
});

it("asks to sign in first", async () => {
  localStorage.clear();
  await show();
  expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/account");
});

it("says so when notifications are blocked", async () => {
  push.permission = "denied";
  await show();
  expect(await screen.findByText(/Notifications are turned off for Gritleaf/)).toBeInTheDocument();
});

it("on an iPhone, says to install the app; elsewhere that it can't", async () => {
  vi.stubGlobal("Notification", undefined);
  Reflect.deleteProperty(window, "Notification");
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
  const view = await show();
  expect(await screen.findByRole("link", { name: "Show me how" })).toHaveAttribute(
    "href",
    "/data#install",
  );
  view.unmount();
  agent.mockReturnValue("Linux");
  await show();
  expect(await screen.findByText("This browser can't show reminders.")).toBeInTheDocument();
});

it("says so when the choices can't be read", async () => {
  vi.spyOn(getDb().meta, "get").mockRejectedValue(new Error("closed"));
  await show();
  expect(await screen.findByRole("alert")).toHaveTextContent("Your reminders didn't load.");
});
