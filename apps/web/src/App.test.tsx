import { createMemoryHistory } from "@tanstack/react-router";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, createQueryClient } from "./App.tsx";

function renderAt(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App history={history} />);
  return history;
}

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
// Both navs are in the DOM (CSS shows one per screen size); test the rail.
const rail = () => screen.getAllByRole("navigation", { name: "Main" })[0]!;

describe("App shell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("opens on Food and redirects / there", async () => {
    const history = renderAt("/");
    expect(await heading("Food")).toBeInTheDocument();
    expect(history.location.pathname).toBe("/food");
  });

  it("has the four sections in order, with the current one marked", async () => {
    renderAt("/gym");
    await heading("Gym");
    for (const nav of screen.getAllByRole("navigation", { name: "Main" })) {
      const links = within(nav).getAllByRole("link");
      expect(links.map((l) => l.textContent)).toEqual(["Food", "Gym", "Progress", "Friends"]);
      expect(within(nav).getByRole("link", { name: "Gym" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(within(nav).getByRole("link", { name: "Food" })).not.toHaveAttribute("aria-current");
    }
  });

  it("navigates between sections", async () => {
    const user = userEvent.setup();
    const history = renderAt("/food");
    await heading("Food");
    for (const name of ["Gym", "Progress", "Friends", "Food"]) {
      await user.click(within(rail()).getByRole("link", { name }));
      expect(await heading(name)).toBeInTheDocument();
      expect(history.location.pathname).toBe(`/${name.toLowerCase()}`);
    }
  });

  it("shows the Gritleaf brand", async () => {
    renderAt("/food");
    await heading("Food");
    // Phone top-bar symbol + rail lockup.
    expect(screen.getAllByRole("img", { name: "Gritleaf" })).toHaveLength(2);
    expect(screen.getByAltText("Gritleaf")).toHaveAttribute("src");
  });

  it("has the theme switcher on Friends and links to the component gallery", async () => {
    const user = userEvent.setup();
    const history = renderAt("/friends");
    await heading("Friends");
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Component gallery" }));
    expect(await heading("Components")).toBeInTheDocument();
    expect(history.location.pathname).toBe("/design");
  });

  it("shows a not-found page for unknown paths", async () => {
    renderAt("/nope");
    expect(await heading("Not found")).toBeInTheDocument();
  });

  it("shows an Offline badge while offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderAt("/food");
    await heading("Food");
    const badges = screen.getAllByTestId("offline-badge");
    for (const b of badges) expect(b).toHaveTextContent("Offline");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    for (const b of badges) expect(b).not.toBeVisible();
  });

  it("uses the test auth bypass user when one is stored", async () => {
    localStorage.setItem(
      "gritleaf-test-auth-bypass",
      JSON.stringify({ id: "t1", name: "Test User", email: "test@example.test" }),
    );
    renderAt("/friends");
    await heading("Friends");
    expect(screen.getByTestId("signed-in-as")).toHaveTextContent("Signed in as Test User");
  });

  it("is signed out by default", async () => {
    renderAt("/friends");
    await heading("Friends");
    expect(screen.getByTestId("signed-in-as")).toHaveTextContent("Not signed in");
  });

  it("links Gym to the exercise library and opens exercise pages by id", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    const history = renderAt("/gym");
    await heading("Gym");
    await user.click(screen.getByRole("link", { name: "Exercise library" }));
    expect(await heading("Exercises")).toBeInTheDocument();
    expect(history.location.pathname).toBe("/gym/exercises");
    history.push("/gym/exercises/ex:nope");
    expect(await heading("Exercise")).toBeInTheDocument();
    history.push("/gym/exercises/new");
    expect(await heading("New exercise")).toBeInTheDocument();
  });
});

describe("createQueryClient", () => {
  it("is offline-first", () => {
    const opts = createQueryClient().getDefaultOptions();
    expect(opts.queries?.networkMode).toBe("offlineFirst");
    expect(opts.mutations?.networkMode).toBe("offlineFirst");
  });
});
