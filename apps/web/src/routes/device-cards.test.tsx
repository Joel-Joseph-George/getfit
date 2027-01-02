import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchInstall } from "../lib/install.ts";
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
import { InstallCard, KeepDataCard, useKeepState } from "./device-cards.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const KeepCard = () => <KeepDataCard keep={useKeepState()} />;

describe("KeepDataCard", () => {
  const status = () => screen.getByTestId("keep-status");
  const ASK = { name: "Ask it to keep my data" };
  function withStorage(persist: () => Promise<boolean>, persisted = () => Promise.resolve(false)) {
    vi.stubGlobal("navigator", { storage: { persist, persisted } });
    render(<KeepCard />);
  }

  it("asks the browser and says when it agrees", async () => {
    withStorage(() => Promise.resolve(true));
    await userEvent.click(await screen.findByRole("button", ASK));
    await waitFor(() => expect(status()).toHaveTextContent("has agreed not to clear"));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says what helps when it refuses, and can ask again", async () => {
    withStorage(() => Promise.resolve(false));
    await userEvent.click(await screen.findByRole("button", ASK));
    await waitFor(() => expect(status()).toHaveTextContent("It said no for now."));
    expect(screen.getByRole("button", ASK)).toBeEnabled();
  });

  it("reports an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    withStorage(() => Promise.reject(new Error("broken")));
    await userEvent.click(await screen.findByRole("button", ASK));
    expect(await screen.findByRole("alert")).toHaveTextContent("didn't work");
  });

  it("suggests backups when the browser can't be asked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    withStorage(
      () => Promise.resolve(true),
      () => Promise.reject(new Error("blocked")),
    );
    await waitFor(() => expect(status()).toHaveTextContent("Export a backup now and then."));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("InstallCard", () => {
  let stop: () => void;
  beforeEach(() => {
    stop = watchInstall();
  });
  afterEach(() => stop());

  it("shows Safari's steps, with a warning that the app starts empty", () => {
    const { rerender } = render(<InstallCard platform="ios" />);
    expect(screen.getByText(/Add to Home Screen, then Add/)).toBeInTheDocument();
    expect(screen.getByText(/The installed app starts empty/)).toBeInTheDocument();
    rerender(<InstallCard platform="mac-safari" />);
    expect(screen.getByText(/Add to Dock/)).toBeInTheDocument();
    rerender(<InstallCard platform="other" />);
    expect(screen.getByText(/Install app or Add to Home screen/)).toBeInTheDocument();
    expect(screen.queryByText(/starts empty/)).not.toBeInTheDocument();
  });

  it("says how the data gets into the app: with the account, or a backup without one", () => {
    render(<InstallCard platform="ios" />);
    expect(screen.getByText(/sign in here and in the app.*Or export a backup/)).toBeInTheDocument();
    cleanup();
    const asha = { id: "u1", name: "Asha", email: "asha@gmail.com" };
    localStorage.setItem(USER_KEY, JSON.stringify(asha));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false); // No check with the server.
    render(
      <AuthProvider>
        <InstallCard platform="ios" />
      </AuthProvider>,
    );
    expect(screen.getByText(/Sign in there with the same Google account/)).toBeInTheDocument();
    expect(screen.queryByText(/backup/)).not.toBeInTheDocument();
    localStorage.clear();
  });

  it("uses the browser's prompt when there is one, then says it's installed", async () => {
    render(<InstallCard platform="other" />);
    const prompt = vi.fn(() => Promise.resolve());
    act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }));
    });
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(prompt).toHaveBeenCalledOnce();
    act(() => void window.dispatchEvent(new Event("appinstalled")));
    expect(screen.getByRole("status")).toHaveTextContent("Installed.");
  });

  it("isn't there in the installed app", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = render(<InstallCard />);
    expect(container).toBeEmptyDOMElement();
  });
});
