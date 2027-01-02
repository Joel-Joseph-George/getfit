import { useEffect, useState } from "react";
import { useAuth } from "../auth/auth.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { askToKeep, keepState, type KeepState } from "../data/keep-data.ts";
import { askToInstall, platformOf, useInstall, type Platform } from "../lib/install.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";

/** The parts of "Data on this device" about the browser: keeping data and installing (#41). */

const KEEP_TEXT: Record<KeepState, string> = {
  kept: "Your browser has agreed not to clear your data when space runs low.",
  "not-kept": "If this device runs low on space, your browser may clear what you've logged.",
  unsupported:
    "This browser can't promise to keep what you've logged. Export a backup now and then.",
};

/** Whether the browser keeps the data; undefined until it has said so. */
export function useKeepState() {
  const [state, setState] = useState<KeepState>();

  useEffect(() => {
    let live = true;
    keepState().then(
      (s) => live && setState(s),
      (cause: unknown) => {
        console.error("Reading the storage state failed", cause);
        if (live) setState("unsupported");
      },
    );
    return () => {
      live = false;
    };
  }, []);
  return [state, setState] as const;
}

export function KeepDataCard({
  keep: [state, setState],
}: {
  keep: ReturnType<typeof useKeepState>;
}) {
  const { run, error, busy } = useAction();
  const [refused, setRefused] = useState(false);

  const ask = () =>
    void run(async () => {
      const next = await askToKeep();
      setState(next);
      setRefused(next === "not-kept");
    }, "Asking your browser didn't work. Try again.");

  return (
    <Card role="group" aria-label="Keep your data">
      <CardHeader>
        <CardTitle>Keep your data</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0" role="status" data-testid="keep-status">
          {state ? KEEP_TEXT[state] : "Checking…"}
          {refused && " It said no for now. Installing Gritleaf can help, and so does a backup."}
        </p>
        {state === "not-kept" && (
          <div>
            <Button variant="secondary" disabled={busy} onClick={ask}>
              Ask it to keep my data
            </Button>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

const STEPS: Record<Platform, string[]> = {
  ios: [
    "Tap Share. If you don't see it, tap the button beside the address first.",
    "Tap Add to Home Screen, then Add. It may be under View More.",
  ],
  "mac-safari": ["In the menu bar, open File.", "Choose Add to Dock, then Add."],
  other: ["Open your browser's menu.", "Choose Install app or Add to Home screen, if it's there."],
};

export function InstallCard({ platform = platformOf() }: { platform?: Platform }) {
  const { user } = useAuth();
  const state = useInstall();
  const { run, error, busy } = useAction();
  if (state === "app") return null;
  return (
    <Card role="group" aria-label="Install Gritleaf">
      <CardHeader>
        <CardTitle>Install Gritleaf</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0" role="status">
          {state === "installed"
            ? "Installed. Open Gritleaf from your apps from now on."
            : "Open it like any other app, full screen and offline."}
        </p>
        {state === "ready" && (
          <div>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void run(askToInstall, "Your browser couldn't install it. Try again.")}
            >
              Install
            </Button>
          </div>
        )}
        {state === "manual" && (
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5">
            {STEPS[platform].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        )}
        {state === "manual" && platform !== "other" && (
          // Safari gives an installed web app its own, separate storage.
          <p className="m-0 text-secondary text-muted">
            The installed app starts empty.{" "}
            {user
              ? "Sign in there with the same Google account, and what you've logged comes back."
              : "If you've logged anything here, sign in here and in the app with the same Google account. Or export a backup here, then restore it in the app."}
          </p>
        )}
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}
